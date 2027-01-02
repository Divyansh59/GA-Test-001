import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { TrackerSnapshot } from '../../shared/types';
import type { TrackerAdapter } from '../interfaces';
import { parseWin32SnapshotLine } from './launcher-parser';

/**
 * HUMAN-ONLY ZONE: Persistent read-only Win32 foreground window & idle detector.
 *
 * Security & privacy invariants:
 * - Static script constant; zero interpolation of user data or game titles/paths.
 * - Uses GetLastInputInfo tick delta only (never records keystrokes, mouse coords, or screenshots).
 * - Uses unsigned 32-bit subtraction to handle Windows TickCount wrap-around after ~49.7 days.
 * - Single persistent PowerShell process compiled once to avoid per-tick spawn CPU overhead.
 */
const STATIC_TRACKER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class PlayShelfWin32 {
  [StructLayout(LayoutKind.Sequential)]
  struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr hProc, uint flags, StringBuilder path, ref uint size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  public static string Poll() {
    var lii = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO)) };
    uint idleMs = 0;
    if (GetLastInputInfo(ref lii)) {
      unchecked { idleMs = (uint)Environment.TickCount - lii.dwTime; }
    }
    var hwnd = GetForegroundWindow();
    string exe = "";
    string title = "";
    if (hwnd != IntPtr.Zero) {
      var tb = new StringBuilder(512);
      GetWindowText(hwnd, tb, tb.Capacity);
      title = tb.ToString();
      uint pid = 0;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid > 0) {
        var proc = OpenProcess(0x1000, false, pid);
        if (proc != IntPtr.Zero) {
          try {
            uint cap = 1024;
            var pb = new StringBuilder((int)cap);
            if (QueryFullProcessImageName(proc, 0, pb, ref cap)) { exe = pb.ToString(); }
          } finally { CloseHandle(proc); }
        }
      }
    }
    string name = string.IsNullOrEmpty(exe) ? "" : System.IO.Path.GetFileName(exe);
    Func<string, string> esc = s => {
      var sb = new StringBuilder();
      foreach (char c in (s ?? "")) {
        if (c == '\\\\') sb.Append("\\\\\\\\");
        else if (c == '\\"') sb.Append("\\\\\\"");
        else if (c < ' ') sb.Append(' ');
        else sb.Append(c);
      }
      return sb.ToString();
    };
    return "{\\"exe\\":\\"" + esc(exe) + "\\",\\"name\\":\\"" + esc(name) + "\\",\\"title\\":\\"" + esc(title) + "\\",\\"idleMs\\":" + idleMs + "}";
  }
}
"@
while ($null -ne [Console]::In.ReadLine()) {
  [Console]::Out.WriteLine([PlayShelfWin32]::Poll())
  [Console]::Out.Flush()
}
`;

const SNAPSHOT_TIMEOUT_MS = 3_000;
const RESTART_COOLDOWN_MS = 5_000;

type TrackerWorker = ChildProcessByStdio<Writable, Readable, null>;

export class Win32TrackerAdapter implements TrackerAdapter {
  readonly mode = 'windows-live' as const;

  private worker: TrackerWorker | null = null;
  private stdoutBuffer = '';
  private nextRestartAtMs = 0;
  private pendingResolve: ((line: string) => void) | null = null;

  async getSnapshot(timestampMs: number, isTrackingPaused: boolean): Promise<TrackerSnapshot> {
    if (process.platform !== 'win32') {
      return parseWin32SnapshotLine('', timestampMs, isTrackingPaused);
    }

    const worker = this.ensureWorker(timestampMs);
    if (!worker || this.pendingResolve) {
      return parseWin32SnapshotLine('', timestampMs, isTrackingPaused);
    }

    const line = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingResolve === finish) {
          this.pendingResolve = null;
        }
        resolve('');
      }, SNAPSHOT_TIMEOUT_MS);

      const finish = (output: string): void => {
        clearTimeout(timer);
        resolve(output);
      };

      this.pendingResolve = finish;
      worker.stdin.write('TICK\n', (error) => {
        if (error && this.pendingResolve === finish) {
          this.pendingResolve = null;
          clearTimeout(timer);
          resolve('');
        }
      });
    });

    return parseWin32SnapshotLine(line, timestampMs, isTrackingPaused);
  }

  dispose(): Promise<void> {
    const child = this.worker;
    this.worker = null;
    this.stdoutBuffer = '';
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve('');
    }
    if (child && !child.killed) {
      child.kill();
    }
    return Promise.resolve();
  }

  private ensureWorker(nowMs: number): TrackerWorker | null {
    if (this.worker && !this.worker.killed) {
      return this.worker;
    }
    if (nowMs < this.nextRestartAtMs) {
      return null;
    }

    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', STATIC_TRACKER_SCRIPT],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
    );

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (this.stdoutBuffer.length + chunk.length > 65_536) {
        this.stdoutBuffer = '';
      }
      this.stdoutBuffer += chunk;
      const newlineIndex = this.stdoutBuffer.indexOf('\n');
      if (newlineIndex !== -1) {
        const line = this.stdoutBuffer.slice(0, newlineIndex);
        this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);
        const resolve = this.pendingResolve;
        this.pendingResolve = null;
        resolve?.(line);
      }
    });

    const handleExit = (): void => {
      if (this.worker === child) {
        this.worker = null;
        this.stdoutBuffer = '';
        this.nextRestartAtMs = Date.now() + RESTART_COOLDOWN_MS;
      }
      if (this.pendingResolve) {
        const resolve = this.pendingResolve;
        this.pendingResolve = null;
        resolve('');
      }
    };

    child.on('exit', handleExit);
    child.on('error', handleExit);

    this.worker = child;
    return child;
  }
}
