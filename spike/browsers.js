const http=require("http"),fs=require("fs"),{chromium}=require("playwright");
const XCSP=fs.readFileSync("x-csp.txt","utf8").trim();
const csp={"/x":XCSP,"/strict":"default-src 'none'; script-src 'none'; connect-src 'none'"};
// Serves one post under X's policy and one under a policy that blocks every script.
http.createServer((q,r)=>{r.setHeader("content-type","text/html");if(csp[q.url])r.setHeader("content-security-policy",csp[q.url]);
 r.end('<article data-testid="tweet"><div data-testid="tweetText">AI is a game changer. let that sink in \u{1F447}</div></article>')}).listen(8123,main);
const read=()=>{const d=document.documentElement;return ["content","bg","done"].map(k=>k+": "+d.getAttribute("data-"+k)).join(" | ")};
async function main(){
 const go=async(name,f)=>{try{await f()}catch(e){console.log(name,"ERROR",String(e).slice(0,400))}};
 await Promise.all([go("chrome",async()=>{const x=process.cwd()+"/out/chrome";
  const c=await chromium.launchPersistentContext("",{channel:"chromium",headless:true,args:["--disable-extensions-except="+x,"--load-extension="+x]});
  const p=await c.newPage();for(const u of ["/x","/strict"]){await p.goto("http://127.0.0.1:8123"+u);await p.waitForTimeout(2500);console.log("chromium",c.browser()?.version()||"",u,await p.evaluate(read));}await c.close()}),
 go("firefox",async()=>{const {Builder}=require("selenium-webdriver"),ff=require("selenium-webdriver/firefox");
  const gd=require("child_process").execSync("find /tmp -name geckodriver -type f -size +1M 2>/dev/null | head -1").toString().trim();
  const o=new ff.Options().addArguments("-headless").setBinary(process.cwd()+"/firefox/firefox");
  const d=await new Builder().forBrowser("firefox").setFirefoxOptions(o).setFirefoxService(new ff.ServiceBuilder(gd)).build();
  try{await d.installAddon(process.cwd()+"/ff.zip",true);await d.sleep(1500);
  for(const u of ["/x","/strict"]){await d.get("http://127.0.0.1:8123"+u);await d.sleep(2500);console.log("firefox",u,await d.executeScript("return ("+read+")()").catch(e=>"read blocked "+e));}}finally{await d.quit()}})]);
 process.exit(0)}
