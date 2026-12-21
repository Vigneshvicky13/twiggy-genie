import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {commerceTools,commerceApi,runCommerceTool} from './commerce-tools.js';
export function createCommerceMcpServer(base,token){
 const server=new McpServer({name:'twiggy-genie',version:'1.0.0'});
 const api=commerceApi(base,token);
 for(const [name,tool] of Object.entries(commerceTools)){
   server.registerTool(name,{description:tool.description,inputSchema:tool.input,outputSchema:tool.output},
     async args=>{
       try{
         const result=await runCommerceTool(name,args,api);
         return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
       }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
     });
 }
 return server;
}
