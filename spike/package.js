const fs=require("fs");const w=fs.readFileSync("dross.wasm").toString("base64");
for (const b of ["chrome","firefox"]) { fs.mkdirSync("out/"+b,{recursive:true});
 for (const f of ["bg.js","content.js"]) fs.copyFileSync("ext/"+f,"out/"+b+"/"+f);
 fs.writeFileSync("out/"+b+"/score.js",fs.readFileSync("ext/score.js","utf8").replace("__WASM__",w));
 fs.writeFileSync("out/"+b+"/manifest.json",JSON.stringify({manifest_version:3,name:"dross-spike",version:"0.0.1",
  background:b=="chrome"?{service_worker:"bg.js"}:{scripts:["score.js","bg.js"]},
  host_permissions:["http://127.0.0.1/*"],
  content_security_policy:{extension_pages:"script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"},
  content_scripts:[{matches:["http://127.0.0.1/*"],js:["score.js","content.js"]}],
  browser_specific_settings:{gecko:{id:"spike@dross.test"}}}));}
