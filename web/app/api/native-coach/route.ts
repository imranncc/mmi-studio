import {json} from '@/lib/server';
export async function POST(){return json({error:'This older connection has been replaced by the configured tutor. Reload the studio.'},410);}
