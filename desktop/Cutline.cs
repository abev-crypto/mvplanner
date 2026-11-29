using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

internal sealed class CutlineWindow : Form {
    [DllImport("user32.dll")] private static extern bool ReleaseCapture();
    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr window,int message,IntPtr wParam,IntPtr lParam);
    private readonly WebView2 view = new WebView2();
    private readonly string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    private readonly string address;
    private Process service;
    private readonly bool probe;
    public CutlineWindow(bool probe, int port) {
        this.probe = probe;
        address = "http://127.0.0.1:" + port;
        Text = "Cutline · MV Planner";
        FormBorderStyle=FormBorderStyle.None;
        MaximizedBounds=Screen.FromControl(this).WorkingArea;
        BackColor = Color.FromArgb(25,29,32);
        MinimumSize = new Size(860,570);
        Size = new Size(1440,900);
        StartPosition = FormStartPosition.CenterScreen;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        view.CreationProperties = new CoreWebView2CreationProperties {
            UserDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Cutline","WebView2")
        };
        Controls.Add(view);
        Shown += async delegate { await OpenEditor(); };
        FormClosed += delegate { if(service!=null){try {if(!service.HasExited)service.Kill();}catch(InvalidOperationException){} service.Dispose();} };
    }
    protected override CreateParams CreateParams {
        get {
            var cp=base.CreateParams;
            cp.Style |= 0x00040000 | 0x00020000 | 0x00010000 | 0x00080000;
            return cp;
        }
    }
    protected override void WndProc(ref Message m) {
        if(m.Msg==0x83 && m.WParam!=IntPtr.Zero){m.Result=IntPtr.Zero;return;}
        base.WndProc(ref m);
    }
    private async Task<bool> Ready() {
        try {
            using(var client=new WebClient()) {
                client.Proxy=null;
                string actual=await client.DownloadStringTaskAsync(address+"/api/desktop");
                if(!String.Equals(root,actual,StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Another Cutline installation is using "+address+". Close it before starting this copy.");
                return true;
            }
        }catch(WebException e){
            if(e.Status==WebExceptionStatus.ProtocolError)throw new InvalidOperationException("Close the older Cutline server before starting this version.");
            return false;
        }
    }
    private async Task OpenEditor(){
        try {
            await view.EnsureCoreWebView2Async();
            if(probe)Console.WriteLine("CUTLINE_WEBVIEW_READY "+view.CoreWebView2.Environment.BrowserVersionString);
            if(!await Ready()){
                var options=new ProcessStartInfo("node.exe","server.mjs"){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true};
                service=Process.Start(options);
                bool ready=false;
                for(int i=0;i<80&&!IsDisposed;i++){
                    if(service.HasExited)throw new InvalidOperationException("Local service stopped ("+service.ExitCode+"). Check Node.js and the PORT setting.");
                    if(await Ready()){ready=true;break;}
                    await Task.Delay(100);
                }
                if(!ready)throw new InvalidOperationException("Local service could not be reached at "+address);
            }
            if(IsDisposed)return;
            view.CoreWebView2.Settings.AreDefaultContextMenusEnabled=false;
            view.CoreWebView2.Settings.IsZoomControlEnabled=false;
            view.CoreWebView2.WebMessageReceived+=(o,e)=>{
                if(e.Source.TrimEnd('/')!=address)return;
                string cmd=e.TryGetWebMessageAsString();
                if(cmd=="min"){WindowState=FormWindowState.Minimized;return;}
                if(cmd=="max"){MaximizedBounds=Screen.FromControl(this).WorkingArea;WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;return;}
                if(cmd=="close"){BeginInvoke((Action)Close);return;}
                string[] edges={"left","right","top","topLeft","topRight","bottom","bottomLeft","bottomRight"};
                int edge=Array.IndexOf(edges,cmd);
                if(cmd=="drag"||edge>=0){ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)(edge<0?2:10+edge),IntPtr.Zero);}
            };
            var previousBounds=Bounds;
            var previousState=WindowState;
            view.CoreWebView2.ContainsFullScreenElementChanged+=delegate {
                if(view.CoreWebView2.ContainsFullScreenElement){
                    previousState=WindowState;previousBounds=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
                    WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=Screen.FromControl(this).Bounds;
                }else{
                    FormBorderStyle=FormBorderStyle.None;Bounds=previousBounds;WindowState=previousState;
                }
            };
            view.CoreWebView2.NavigationStarting+=(o,e)=>{Uri target;if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out target)||target.GetLeftPart(UriPartial.Authority)!=address)e.Cancel=true;};
            view.CoreWebView2.NewWindowRequested+=(o,e)=>{e.Handled=true;Uri u;if(Uri.TryCreate(e.Uri,UriKind.Absolute,out u)&&(u.Scheme=="https"||u.Scheme=="http"))Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});};
            if(probe)view.CoreWebView2.NavigationCompleted+=async (o,e)=>{
                for(int i=0;i<80&&!IsDisposed;i++){if(await view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('.tlrow')")=="true"){Console.WriteLine("CUTLINE_NATIVE_READY");
                    await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-window=max]').click()");
                    for(int j=0;j<40&&WindowState!=FormWindowState.Maximized;j++)await Task.Delay(50);
                    if(WindowState!=FormWindowState.Maximized){Console.Error.WriteLine("Title bar maximize failed");Environment.ExitCode=3;}
                    else Console.WriteLine("CUTLINE_TITLEBAR_READY");
                    Close();return;}await Task.Delay(100);}
                Environment.ExitCode=2;Close();
            };
            view.Source=new Uri(address);
        }catch(Exception e){
            if(!IsDisposed){if(probe)Console.Error.WriteLine(e.Message);else MessageBox.Show(this,e.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Error);Environment.ExitCode=1;Close();}
        }
    }
    [STAThread] public static void Main(string[] args){
        int port;if(!int.TryParse(Environment.GetEnvironmentVariable("PORT"),out port))port=47831;
        bool first;using(var gate=new Mutex(true,"Local\\CutlineDesktop-"+port,out first)){
            if(!first)return;
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new CutlineWindow(Array.IndexOf(args,"--smoke")>=0,port));
        }
    }
}
