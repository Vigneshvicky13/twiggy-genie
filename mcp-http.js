// Local Streamable HTTP development adapter.
import http from 'node:http';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {createCommerceMcpServer} from './mcp-server.js';
const server=http.createServer(async(req,res)=>{
 if(new URL(req.url,'http://localhost').pathname!=='/mcp'){res.writeHead(404);return res.end()}
 if(req.method!=='POST'){res.writeHead(405,{'Allow':'POST'});return res.end()}
 const mcp=createCommerceMcpServer(process.env.TWIGGY_API_URL||'http://localhost:3000');
 const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 res.on('close',()=>{void transport.close();void mcp.close()});
 try{
   await mcp.connect(transport);
   await transport.handleRequest(req,res);
 }catch(e){
   if(!res.headersSent){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}))}
 }
});
server.listen(process.env.MCP_PORT||3001,'127.0.0.1',()=>console.log('Local MCP: http://127.0.0.1:'+(process.env.MCP_PORT||3001)+'/mcp'));
