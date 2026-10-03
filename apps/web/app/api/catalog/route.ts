import {catalog} from '@/lib/store';
export const dynamic='force-dynamic';
export async function GET(){return Response.json({products:await catalog()},{headers:{'Cache-Control':'no-store'}});}
