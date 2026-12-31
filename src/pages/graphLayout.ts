import type { Session } from '../types'

export type Point = {x:number,y:number}
export type Vertex = Point & {
  id:string, label:string, kind:'Workspace'|'Website'|'Shared resource',
  rows:Session[], links:Vertex[], vx:number, vy:number
}
type Edge = [Vertex,Vertex]
type Network = {nodes:Vertex[], edges:Edge[]}

export function network(rows:Session[],width:number,height:number) {
  const nodes:Vertex[] = [], edges:Edge[] = []
  const groups = new Map<string,Vertex[]>()
  function add(kind:Vertex['kind'],label:string,rows:Session[]) {
    const i=nodes.length, angle=i*2.4, r=52*Math.sqrt(i)
    const node:Vertex={id:String(i),kind,label,rows,links:[],vx:0,vy:0,x:r*Math.cos(angle),y:r*Math.sin(angle)}
    nodes.push(node)
    return node
  }
  for(const row of rows) {
    const workspace=add('Workspace',row.title,[row])
    const hosts=new Set(row.urls.map(url=>new URL(url).hostname))
    for(const key of new Set([...hosts,...row.urls])) {
      if(!groups.has(key)) groups.set(key,[])
      groups.get(key)!.push(workspace)
    }
  }
  for(const [key,linked] of groups) {
    const shared=key.includes('://')
    if(shared && linked.length<2) continue
    const node=add(shared?'Shared resource':'Website',key,linked.map(n=>n.rows[0]))
    for(const other of linked) {
      edges.push([node,other])
      node.links.push(other)
      other.links.push(node)
    }
  }
  const graph={nodes,edges}
  for(let i=0;i<(nodes.length>300?36:110);i++) step(graph)
  // Fit once. Rescaling during a drag would move the grabbed node off the pointer.
  const bounds=nodes.reduce((b,n)=>({x:Math.max(b.x,Math.abs(n.x)),y:Math.max(b.y,Math.abs(n.y))}),{x:1,y:1})
  const fit=Math.max(.01,Math.min(1.8,(width-64)/(2*bounds.x),(height-80)/(2*bounds.y)))
  for(const n of nodes) {n.vx=n.vy=0}
  return {...graph,fit}
}

// Short-range repulsion uses spatial buckets so distant clusters need no pair checks.
export function step({nodes,edges}:Network,pinned?:Vertex) {
  const grid=new Map<string,Vertex[]>()
  for(const n of nodes) {
    n.vx-=n.x*.003
    n.vy-=n.y*.003
    const col=Math.floor(n.x/150),row=Math.floor(n.y/150)
    for(let i=col-1;i<=col+1;i++) for(let j=row-1;j<=row+1;j++) {
      for(const other of grid.get(i+','+j)??[]) {
        const dx=n.x-other.x,dy=n.y-other.y
        const distance=Math.sqrt(dx*dx+dy*dy)
        if(distance>=150) continue
        const force=.055*(150-distance)/Math.max(1,distance)
        const x=distance?dx*force:6,y=dy*force
        n.vx+=x; other.vx-=x
        n.vy+=y; other.vy-=y
      }
    }
    const key=col+','+row
    if(!grid.has(key)) grid.set(key,[])
    grid.get(key)!.push(n)
  }
  for(const [a,b] of edges) {
    const dx=a.x-b.x,dy=a.y-b.y
    const distance=Math.max(1,Math.sqrt(dx*dx+dy*dy))
    const force=.12*(distance-92)/distance
    const fa=force/Math.sqrt(a.links.length),fb=force/Math.sqrt(b.links.length)
    a.vx-=dx*fa; a.vy-=dy*fa
    b.vx+=dx*fb; b.vy+=dy*fb
  }
  for(const n of nodes) {
    if(n===pinned) {n.vx=n.vy=0; continue}
    n.x+=n.vx*=.72
    n.y+=n.vy*=.72
  }
}

type Box=Point & {w:number,h:number}
export function labels(points:(Point & {node:Vertex,r:number})[],width:number,height:number,measure:(s:string)=>number) {
  const occupied:Box[]=points.map(({x,y,r})=>({x,y,w:r+3,h:r+3}))
  const result:{node:Vertex,text:string,box:Box}[]=[]
  for(const {node,x,y,r} of points) {
    let text=node.kind==='Shared resource'?new URL(node.label).pathname.split('/').filter(Boolean).pop() || 'Shared link':node.label
    const limit=Math.min(166,width*.45)
    if(measure(text)>limit) {
      const chars=Array.from(text).slice(0,32)
      while(chars.length && measure(chars.join('')+'…')>limit) chars.pop()
      text=chars.join('')+'…'
    }
    const w=measure(text)/2+5,h=10
    const dy=r+15,dx=r+w+4
    for(const [ox,oy] of [[0,dy],[0,-dy],[dx,0],[-dx,0],[dx,dy],[-dx,-dy]]) {
      const box={x:x+ox,y:y+oy,w,h}
      if(Math.abs(box.x)+w>width/2 || Math.abs(box.y)+h>height/2) continue
      if(occupied.some(b=>Math.abs(b.x-box.x)<w+b.w && Math.abs(b.y-box.y)<h+b.h)) continue
      occupied.push(box)
      result.push({node,text,box})
      break
    }
  }
  return result
}
