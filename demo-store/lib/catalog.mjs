// Synthetic fashion portfolio catalogue. Amounts are integer paise; never payments.
export const catalog=Object.freeze([
{"id":"tee-01","name":"Essential Cotton Tee","category":"T-Shirts","description":"A relaxed cotton crew-neck, sample size M.","price":34900,"art":"tee","color":"rose"},
{"id":"shirt-01","name":"Floral Resort Shirt","category":"Shirts","description":"A printed resort-style shirt, sample size M.","price":54900,"art":"shirt","color":"sand"},
{"id":"tote-01","name":"Everyday Canvas Tote","category":"Accessories","description":"A structured canvas tote with an easy shoulder strap.","price":69900,"art":"tote","color":"lavender"},
{"id":"denim-01","name":"Straight-Leg Denim","category":"Bottoms","description":"A classic straight silhouette, sample waist 30.","price":89900,"art":"denim","color":"blue"},
{"id":"cap-01","name":"Weekend Cap","category":"Accessories","description":"An adjustable six-panel cap in a neutral colour.","price":44900,"art":"cap","color":"sand"},
{"id":"jacket-01","name":"Studio Layer Jacket","category":"Outerwear","description":"A light statement layer, sample size M.","price":129900,"art":"jacket","color":"rose"}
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
