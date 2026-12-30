// Synthetic non-tobacco portfolio catalogue. Amounts are integer paise; never payments.
export const catalog=Object.freeze([
{id:'paper-01',name:'Daily Notes',category:'Stationery',description:'A simple A5 notebook for everyday ideas.',price:34900,art:'notebook',color:'rose'},
{id:'cup-01',name:'Morning Ceramic',category:'Home',description:'A matte ceramic mug with a generous handle.',price:54900,art:'mug',color:'sand'},
{id:'bag-01',name:'Everyday Canvas',category:'Accessories',description:'A reusable canvas tote for daily essentials.',price:69900,art:'tote',color:'lavender'},
{id:'bottle-01',name:'Trail Bottle',category:'Accessories',description:'A lightweight reusable water bottle.',price:89900,art:'bottle',color:'blue'},
{id:'desk-01',name:'The Desk Tray',category:'Home',description:'A tidy place for pens, keys and small essentials.',price:44900,art:'tray',color:'sand'},
{id:'lamp-01',name:'Soft Glow',category:'Home',description:'A compact decorative desk lamp.',price:129900,art:'lamp',color:'rose'}
].map(Object.freeze));
export const statuses=['confirmed','packed','in_transit','delivered'];
export const error=(status,message)=>Object.assign(new Error(message),{status});
export function validateAction(action,payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw error(400,'Invalid action payload.');
 const exact=(keys)=>Object.keys(payload).length===keys.length&&keys.every(k=>Object.hasOwn(payload,k));
 if(action==='state'&&exact([]))return {};
 if(action==='cart'&&exact(['productId','quantity'])&&catalog.some(p=>p.id===payload.productId)&&Number.isSafeInteger(payload.quantity)&&payload.quantity>=0&&payload.quantity<=10)return payload;
 if(action==='order'&&exact(['requestId'])&&typeof payload.requestId==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(payload.requestId))return payload;
 if(action==='advance'&&exact(['orderId'])&&typeof payload.orderId==='string'&&/^[a-f0-9-]{36}$/.test(payload.orderId))return payload;
 throw error(400,'Invalid or unsupported demo action.');
}
