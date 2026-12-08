import { appleBackend, appCheckToken } from './apple-backend';
import type { StateCode } from './app-states';

// AppSync publishes revision notices. The authenticated HTTPS read supplies the actual state.
export function subscribeAircraftRevisions(state:StateCode, refresh:()=>void):()=>void {
  let stopped=false, socket:WebSocket|undefined, retry:ReturnType<typeof setTimeout>|undefined;
  let keepalive:ReturnType<typeof setTimeout>|undefined, delay=1000;
  function reconnect() {
    clearTimeout(keepalive);
    if (stopped) return;
    retry=setTimeout(connect,delay);
    delay=Math.min(delay*2,30000);
  }
  async function connect() {
    try {
      const auth={host:appleBackend.eventsHost,Authorization:await appCheckToken()};
      if (stopped) return;
      const base64=btoa(JSON.stringify(auth)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
      const ws=new WebSocket(appleBackend.eventsUrl,['aws-appsync-event-ws','header-'+base64]);
      socket=ws;
      const id=crypto.randomUUID();
      const arm=(ms:number)=>{ clearTimeout(keepalive); keepalive=setTimeout(()=>ws.close(),ms); };
      arm(15000);
      let timeout=300000;
      ws.onopen=()=>ws.send(JSON.stringify({type:'connection_init'}));
      ws.onmessage=event=>{
        if(stopped) return;
        let packet;
        try { packet=JSON.parse(event.data); } catch { ws.close(); return; }
        if(packet.type==='connection_ack'){
          timeout=Number(packet.connectionTimeoutMs)||timeout;
          ws.send(JSON.stringify({type:'subscribe',id,channel:'/aircraft/'+state,authorization:auth}));
        }
        if(packet.type==='subscribe_success' && packet.id===id){delay=1000;refresh();}
        if(packet.type==='data' && packet.id===id) refresh();
        if(packet.type==='error'||packet.type==='subscribe_error'||packet.type==='connection_error') ws.close();
        arm(timeout);
      };
      ws.onclose=reconnect;
      ws.onerror=()=>ws.close();
    } catch {reconnect();}
  }
  void connect();
  queueMicrotask(()=>{if(!stopped) refresh();});
  return ()=>{stopped=true;clearTimeout(keepalive);clearTimeout(retry);socket?.close();};
}
