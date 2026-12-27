$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Net;
using System.Net.Sockets;
using System.Threading;
public static class B21TcpRelay {
  private static void Pump(NetworkStream a, NetworkStream b) {
    var buf = new byte[65536];
    try { int n; while ((n = a.Read(buf, 0, buf.Length)) > 0) { b.Write(buf, 0, n); b.Flush(); } } catch { }
    try { a.Close(); } catch { }
    try { b.Close(); } catch { }
  }
  private static void Handle(TcpClient client) {
    try {
      var upstream = new TcpClient();
      upstream.Connect(IPAddress.Loopback, 9222);
      var c = client.GetStream(); var u = upstream.GetStream();
      var t = new Thread(() => Pump(c, u)); t.IsBackground = true; t.Start();
      Pump(u, c);
    } catch { try { client.Close(); } catch { } }
  }
  public static void Run() {
    var listener = new TcpListener(IPAddress.Any, 9223);
    listener.Start();
    while (true) {
      var client = listener.AcceptTcpClient();
      var t = new Thread(() => Handle(client)); t.IsBackground = true; t.Start();
    }
  }
}
"@
[B21TcpRelay]::Run()
