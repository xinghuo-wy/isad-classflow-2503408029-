// ClassFlow demo server: start hidden in the background (no console window).
// Called by the .cmd launcher, or double-click this file (wscript).
(function(){
  var fso = new ActiveXObject("Scripting.FileSystemObject");
  var sh = new ActiveXObject("WScript.Shell");
  var dir = fso.GetParentFolderName(WScript.ScriptFullName);
  var ps = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + dir + "\\serve.ps1\"";
  // 0 = hidden window, false = do not wait
  sh.Run(ps, 0, false);
})();
