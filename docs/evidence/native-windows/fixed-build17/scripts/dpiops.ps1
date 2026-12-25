param([string]$Cmd = 'info')
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class DpiOps {
  [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint LowPart; public int HighPart; }
  [StructLayout(LayoutKind.Sequential)] public struct PathSourceInfo { public LUID adapterId; public uint id; public uint modeInfoIdx; public uint statusFlags; }
  [StructLayout(LayoutKind.Sequential)] public struct Rational { public uint Num; public uint Den; }
  [StructLayout(LayoutKind.Sequential)] public struct PathTargetInfo { public LUID adapterId; public uint id; public uint modeInfoIdx; public uint outputTechnology; public uint rotation; public uint scaling; public Rational refreshRate; public uint scanLineOrdering; public int targetAvailable; public uint statusFlags; }
  [StructLayout(LayoutKind.Sequential)] public struct PathInfo { public PathSourceInfo sourceInfo; public PathTargetInfo targetInfo; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] public struct Header { public int type; public uint size; public LUID adapterId; public uint id; }
  [StructLayout(LayoutKind.Sequential)] public struct GetPacket { public Header header; public int min; public int cur; public int max; }
  [StructLayout(LayoutKind.Sequential)] public struct SetPacket { public Header header; public int relative; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dmDeviceName;
    public short dmSpecVersion; public short dmDriverVersion; public short dmSize; public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX; public int dmPositionY; public int dmDisplayOrientation; public int dmDisplayFixedOutput;
    public short dmColor; public short dmDuplex; public short dmYResolution; public short dmTTOption; public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel; public int dmPelsWidth; public int dmPelsHeight; public int dmDisplayFlags; public int dmDisplayFrequency;
    public int dmICMMethod; public int dmICMIntent; public int dmMediaType; public int dmDitherType; public int dmReserved1; public int dmReserved2;
    public int dmPanningWidth; public int dmPanningHeight;
  }
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPaths, out uint numModes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint numPaths, [Out] PathInfo[] paths, ref uint numModes, IntPtr modes, IntPtr topology);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref GetPacket packet);
  [DllImport("user32.dll")] static extern int DisplayConfigSetDeviceInfo(ref SetPacket packet);
  [DllImport("user32.dll")] static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool EnumDisplaySettings(string device, int modeNum, ref DEVMODE mode);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string device, ref DEVMODE mode, IntPtr hwnd, uint flags, IntPtr lParam);
  public static PathInfo[] Paths(out string err) {
    err = ""; uint np, nm;
    int rc = GetDisplayConfigBufferSizes(2, out np, out nm);
    if (rc != 0) { err = "bufsizes rc=" + rc; return null; }
    if (np == 0) np = 1;
    var paths = new PathInfo[np];
    IntPtr modes = Marshal.AllocHGlobal((int)Math.Max(1, nm) * 64);
    try {
      rc = QueryDisplayConfig(2, ref np, paths, ref nm, modes, IntPtr.Zero);
      if (rc != 0) { err = "query rc=" + rc; return null; }
      var outPaths = new PathInfo[np]; Array.Copy(paths, outPaths, np); return outPaths;
    } finally { Marshal.FreeHGlobal(modes); }
  }
  public static string GetInfo(int index) {
    string err; var paths = Paths(out err);
    if (paths == null) return err;
    if (index < 0 || index >= paths.Length) return "no path " + index + " count=" + paths.Length;
    var p = paths[index]; var g = new GetPacket();
    g.header.type = -3; g.header.size = (uint)Marshal.SizeOf(typeof(GetPacket)); g.header.adapterId = p.sourceInfo.adapterId; g.header.id = p.sourceInfo.id;
    int rc = DisplayConfigGetDeviceInfo(ref g);
    return "rc=" + rc + " min=" + g.min + " cur=" + g.cur + " max=" + g.max + " paths=" + paths.Length + " adapter=" + p.sourceInfo.adapterId.LowPart + "/" + p.sourceInfo.adapterId.HighPart + " source=" + p.sourceInfo.id + " target=" + p.targetInfo.id;
  }
  public static string SetScale(int index, int relative) {
    string err; var paths = Paths(out err);
    if (paths == null) return err;
    if (index < 0 || index >= paths.Length) return "no path " + index + " count=" + paths.Length;
    var p = paths[index]; var s = new SetPacket();
    s.header.type = -4; s.header.size = (uint)Marshal.SizeOf(typeof(SetPacket)); s.header.adapterId = p.sourceInfo.adapterId; s.header.id = p.sourceInfo.id; s.relative = relative;
    int rc = DisplayConfigSetDeviceInfo(ref s);
    return "rc=" + rc + " relative=" + relative + " source=" + p.sourceInfo.id;
  }
  public static uint Dpi() { SetProcessDpiAwarenessContext(new IntPtr(-4)); return GetDpiForSystem(); }
  public static string Modes() {
    var seen = new HashSet<string>(); var vals = new List<string>();
    for (int i = 0; i < 2000; i++) {
      var dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
      if (!EnumDisplaySettings(null, i, ref dm)) break;
      if (dm.dmBitsPerPel == 32) { string k = dm.dmPelsWidth + "x" + dm.dmPelsHeight; if (seen.Add(k)) vals.Add(k); }
    }
    return string.Join(",", vals);
  }
  public static string SetRes(int w, int h) {
    for (int i = 0; i < 2000; i++) {
      var dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
      if (!EnumDisplaySettings(null, i, ref dm)) break;
      if (dm.dmBitsPerPel == 32 && dm.dmPelsWidth == w && dm.dmPelsHeight == h) {
        int rc = ChangeDisplaySettingsEx(null, ref dm, IntPtr.Zero, 1, IntPtr.Zero);
        return "rc=" + rc + " " + w + "x" + h;
      }
    }
    return "mode-not-found " + w + "x" + h;
  }
}
"@
if ($Cmd -eq 'info') {
  "dpi=" + [DpiOps]::Dpi(); "info=" + [DpiOps]::GetInfo(0); "modes=" + [DpiOps]::Modes()
} elseif ($Cmd -like 'set,*') {
  $p = $Cmd.Split(','); "set=" + [DpiOps]::SetScale(0, [int]$p[1]); Start-Sleep -Milliseconds 900; "info=" + [DpiOps]::GetInfo(0); "dpi=" + [DpiOps]::Dpi()
} elseif ($Cmd -like 'res,*') {
  $p = $Cmd.Split(','); "res=" + [DpiOps]::SetRes([int]$p[1], [int]$p[2]); Start-Sleep -Milliseconds 1200; "info=" + [DpiOps]::GetInfo(0); "dpi=" + [DpiOps]::Dpi()
} else { "unknown $Cmd" }
