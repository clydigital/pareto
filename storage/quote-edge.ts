import {handleQuote} from "./quote-on-demand.ts";
Deno.serve(req=>handleQuote(req,name=>Deno.env.get(name),fetch));
