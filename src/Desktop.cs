/* SPDX-License-Identifier: GPL-3.0-only */
using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly: AssemblyTitle("ElectroStep")]
[assembly: AssemblyVersion("1.1.0.0")]
class Desktop : Form {
 const string Home="https://electrostep.invalid/index.html";
 readonly WebView2 view=new WebView2();
 readonly bool test;
 readonly string root=AppDomain.CurrentDomain.BaseDirectory;
 [STAThread] static void Main(string[] args){
  Application.EnableVisualStyles();
  Application.SetCompatibleTextRenderingDefault(false);
  Application.Run(new Desktop(args.Length==1 && args[0]=="--self-test"));
 }
 Desktop(bool check){
  #if SELFTEST
  test=check;
#else
  test=false;
#endif
  Text="ElectroStep  ·  电池工步编辑器";
  Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  MinimumSize=new System.Drawing.Size(840,600);WindowState=FormWindowState.Maximized;
  if(test){Opacity=0;ShowInTaskbar=false;}
  view.Dock=DockStyle.Fill;Controls.Add(view);Shown+=Start;
 }
 void Fail(Exception e){
  if(test)File.WriteAllText(Path.Combine(root,"result.txt"),e.ToString());
  else MessageBox.Show("启动失败，请确认已安装 WebView2 运行时，且解压目录可写。\n"+e.Message,"ElectroStep");
  Environment.ExitCode=1;Close();
 }
 async void Start(object sender,EventArgs args){
  try{
   var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,test?"TestData":"Data"));
   await view.EnsureCoreWebView2Async(env);
   var core=view.CoreWebView2;
   if(test) core.Profile.DefaultDownloadFolderPath=root;
   core.Settings.AreDevToolsEnabled=false;
   core.Settings.AreBrowserAcceleratorKeysEnabled=false;
   core.Settings.AreDefaultContextMenusEnabled=false;
   core.Settings.IsWebMessageEnabled=false;
   core.NewWindowRequested+=(o,e)=>e.Handled=true;
   core.NavigationStarting+=(o,e)=>e.Cancel=e.Uri!=Home;
   core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
   core.WebResourceRequested+=(o,e)=>{
    if(e.Request.Uri==Home)e.Response=env.CreateWebResourceResponse(Assembly.GetExecutingAssembly().GetManifestResourceStream("Editor"),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
    else if(!e.Request.Uri.StartsWith("blob:"))e.Response=env.CreateWebResourceResponse(null,403,"Blocked","");
   };
   core.DownloadStarting+=(o,e)=>{
    var wait=e.GetDeferral();
    BeginInvoke(new Action(()=>{
     try{
      e.Handled=true;
      if(test){e.ResultFilePath=Path.Combine(root,"sample.xml");return;}
      using(var dialog=new SaveFileDialog()){
       dialog.FileName=Path.GetFileName(e.ResultFilePath);
       dialog.DefaultExt=Path.GetExtension(dialog.FileName).TrimStart('.');
       dialog.Filter="工步或方案文件|*."+dialog.DefaultExt;
       dialog.InitialDirectory=root;
       if(dialog.ShowDialog(this)==DialogResult.OK)e.ResultFilePath=dialog.FileName;
       else e.Cancel=true;
      }
     }finally{wait.Complete();}
    }));
   };
   core.NavigationCompleted+=async(o,e)=>{
    try{
     if(!e.IsSuccess)throw new Exception(e.WebErrorStatus.ToString());
     if(!test)return;
     // Hosted runners may block non-interactive WebView2 downloads.
     // Capture the payload after review; browser tests still download the file.
     bool hosted=Environment.GetEnvironmentVariable("GITHUB_ACTIONS")=="true";
     if(hosted) await core.ExecuteScriptAsync("window.downloadFile=(text,ext)=>{if(ext==='xml')window.testXml=btoa(text)}");
     string result=await core.ExecuteScriptAsync(@"(()=>{try{
       const presets=[...$('preset').options].map(o=>o.value);
       for(const p of presets){$('preset').value=p;$('preset').onchange();$('template').click();$('quickXml').click();
       if(!$('review').open||$('reviewExport').hidden||!$('reviewExport').disabled)throw Error($('issues').textContent);
       $('reviewCancel').click()}
       $('preset').value='cycle';$('preset').onchange();$('template').click();$('quickXml').click();$('acceptRisk').click();$('reviewExport').click();return presets.length;
     }catch(err){return String(err)}})()");
     File.WriteAllText(Path.Combine(root,"result.txt"),result);
     if(hosted && result=="7"){
       string payload=await core.ExecuteScriptAsync("window.testXml");
       if(payload=="null")throw new Exception("No XML after confirmation");
       File.WriteAllBytes(Path.Combine(root,"sample.xml"),Convert.FromBase64String(payload.Trim((char)34)));
     }
     for(int i=0;i<100 && !File.Exists(Path.Combine(root,"sample.xml"));i++)
       await System.Threading.Tasks.Task.Delay(100);
     Close();
    }catch(Exception ex){Fail(ex);}
   };
   core.Navigate(Home);
  }catch(Exception ex){Fail(ex);}
 }
}
