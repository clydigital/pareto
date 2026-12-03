/** Minimal structural inputs used by the imported radar. */
export type MarketMonitorRow={id:string;symbol:string;label:string;sourceName:string;sourceUrl:string;frequency:string;type?:string;asOf:string|null;last:number|null;points:readonly {time:number;close:number}[]};
export type BreadthSeries={symbol:string;sourceName:string;sourceUrl:string;points:readonly {date:string;value:number}[]};
