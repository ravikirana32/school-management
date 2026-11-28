import React,{useState} from 'react';
import {ScrollView,Text,TouchableOpacity,View,StyleSheet} from 'react-native';

type CanteenItem={id:string;name:string;price:number|string;allergens?:string[];dietaryTags?:string[]};
type CanteenOrderItem={id:string;itemName:string;quantity:number};
type CanteenOrder={id:string;status:string;total:number|string;studentId:string;items?:CanteenOrderItem[]};
type CanteenResponse<T>={data?:T;error?:string};

export function CanteenPanel({api,tokens,org,school}:{api:string;tokens:{accessToken:string};org:string;school:string}){
 const [orders,setOrders]=useState<CanteenOrder[]>([]),[menu,setMenu]=useState<CanteenItem[]>([]),[error,setError]=useState('');
 async function load(){
  try{
   setError('');
   const root=`${api.replace(/\/$/,'')}/api/v1/${encodeURIComponent(org)}/${encodeURIComponent(school)}/canteen`;
   const get=async<T,>(path:string):Promise<T>=>{
    const response=await fetch(root+path,{headers:{authorization:`Bearer ${tokens.accessToken}`}});
    const body=await response.json() as CanteenResponse<T>;
    if(!response.ok)throw new Error(body.error||'Request failed');
    return body.data as T;
   };
   const [orderRows,menuRows]=await Promise.all([get<CanteenOrder[]>('/orders'),get<CanteenItem[]>('/menu')]);
   setOrders(orderRows||[]);
   setMenu(menuRows||[]);
  }catch(e){setError(e instanceof Error?e.message:'Unable to load canteen');}
 }
 async function serve(id:string){
  try{
   const response=await fetch(`${api.replace(/\/$/,'')}/api/v1/${encodeURIComponent(org)}/${encodeURIComponent(school)}/canteen/orders/${encodeURIComponent(id)}/serve`,{method:'POST',headers:{authorization:`Bearer ${tokens.accessToken}`}});
   const body=await response.json() as CanteenResponse<unknown>;
   if(!response.ok)throw new Error(body.error||'Unable to mark served');
   await load();
  }catch(e){setError(e instanceof Error?e.message:'Unable to mark served');}
 }
 return <ScrollView contentContainerStyle={s.box}><Text style={s.title}>Canteen Operations</Text><TouchableOpacity style={s.button} onPress={()=>void load()}><Text style={s.white}>Refresh orders & menu</Text></TouchableOpacity>{error?<Text style={s.error}>{error}</Text>:null}<Text style={s.heading}>Menu items · {menu.length}</Text>{menu.map(i=><View key={i.id} style={s.card}><Text style={s.item}>{i.name} · ₹{Number(i.price).toFixed(2)}</Text><Text>{i.allergens?.length?`Allergens: ${i.allergens.join(', ')}`:'Allergen labels not provided — verify with kitchen.'}</Text>{i.dietaryTags?.length?<Text>Dietary tags: {i.dietaryTags.join(', ')}</Text>:null}</View>)}<Text style={s.heading}>Orders · {orders.length}</Text>{orders.map(o=><View key={o.id} style={s.card}><Text style={s.item}>Order {o.id.slice(-8)} · {o.status}</Text><Text>₹{Number(o.total).toFixed(2)} · Student {o.studentId}</Text>{o.items?.map(i=><Text key={i.id}>{i.itemName} × {i.quantity}</Text>)}{!['SERVED','CANCELLED'].includes(o.status)?<TouchableOpacity style={s.button} onPress={()=>void serve(o.id)}><Text style={s.white}>Mark served</Text></TouchableOpacity>:null}</View>)}</ScrollView>;
}
const s=StyleSheet.create({box:{padding:14,gap:10},title:{fontSize:22,fontWeight:'700'},heading:{fontSize:16,fontWeight:'700',marginTop:8},item:{fontSize:14,paddingVertical:4},card:{borderWidth:1,borderColor:'#d9deea',borderRadius:8,padding:10,gap:5},button:{backgroundColor:'#2457c5',padding:12,borderRadius:8,alignItems:'center'},white:{color:'#fff',fontWeight:'700'},error:{color:'#b42318'}});
