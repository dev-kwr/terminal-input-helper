const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'),quiet={log(){},warn(){},error(){}};
let checks=0; const ok=(x)=>{assert.ok(x);checks++};
function terminalFixture(){
 const messages=[],calls=[],vscode={env:{language:'ja'},window:{terminals:[],activeTerminal:null,showErrorMessage(message){messages.push(message)}},commands:{async executeCommand(){}}};
 const source=fs.readFileSync(path.join(base,'out/extension.js'),'utf8');const c={exports:{},require(name){return name==='vscode'?vscode:require(name)},setTimeout,console:quiet,Buffer,process};vm.createContext(c);vm.runInContext(source+'\nexports.Provider=InputViewProvider;',c);
 const provider=new c.exports.Provider({},{});provider._view={webview:{postMessage(m){calls.push(m);return Promise.resolve(true)},cspSource:'test'}};
 return {provider,vscode,messages,calls};
}
async function terminal(){
 const {provider,vscode,messages,calls}=terminalFixture();const sent=[];
 const a={name:'A',show(){},sendText(text){sent.push(['A',text])}},b={name:'B',show(){},sendText(text){sent.push(['B',text])}};
 vscode.window.terminals=[a,b];vscode.window.activeTerminal=a;
 provider._queueSendText({text:'hello\nworld',requestId:'1',execute:true});setTimeout(()=>vscode.window.activeTerminal=b,10);await provider._sendQueue;
 ok(sent.length===2&&sent.every(row=>row[0]==='A'));ok(sent[0][1].startsWith('\x1b[200~')&&sent[0][1].endsWith('\x1b[201~'));ok(sent[1][1]==='\r');ok(calls[0].success);
 sent.length=0;calls.length=0;vscode.window.activeTerminal=a;provider._queueSendText({text:'first',requestId:'2',execute:true});provider._queueSendText({text:'second',requestId:'3',execute:true});await provider._sendQueue;ok(sent.map(r=>r[1]).join('|')==='first|\r|second|\r');
 sent.length=0;provider._queueSendText({text:'closed',requestId:'4',execute:true});setTimeout(()=>{vscode.window.terminals=[b]},10);await provider._sendQueue;ok(sent.length===1);ok(calls.at(-1).success===false);ok(messages.length===1);
 vscode.window.activeTerminal=b;provider._queueSendText({text:'recover',requestId:'5',execute:false});await provider._sendQueue;ok(calls.at(-1).success);ok(sent.at(-1)[1]==='recover');
 console.log('TerminalInputHelper: 送信先切替・複数送信・閉鎖・回復・複数行貼り付けを検証');
}
(async()=>{await terminal();console.log(`${checks}項目すべて通過`);})().catch(e=>{console.error(e);process.exitCode=1;});
