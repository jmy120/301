(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DiagramLayout=api;})(typeof window!=='undefined'?window:globalThis,function(){
    'use strict';
    const copy=ps=>ps.map(p=>({x:p.x,y:p.y}));
    const horizontal=(a,b)=>Math.abs(a.y-b.y)<.001;
    const vertical=(a,b)=>Math.abs(a.x-b.x)<.001;
    const orthogonal=ps=>ps.every((p,i)=>!i||horizontal(ps[i-1],p)||vertical(ps[i-1],p));
    function clean(ps){
        const out=[];
        ps.forEach(p=>{if(!out.length||Math.hypot(p.x-out[out.length-1].x,p.y-out[out.length-1].y)>.001)out.push({...p});});
        for(let i=1;i<out.length-1;){
            const a=out[i-1],b=out[i],c=out[i+1];
            if((horizontal(a,b)&&horizontal(b,c)&&(b.x-a.x)*(c.x-b.x)>=0)||(vertical(a,b)&&vertical(b,c)&&(b.y-a.y)*(c.y-b.y)>=0))out.splice(i,1);else i++;
        }
        return out;
    }
    // Only applied to a user's temporary edit. Imported paths bypass all normalization.
    function follow(ps,first,last){
        if(first.x===last.x&&first.y===last.y)return ps.map(p=>({x:p.x+first.x,y:p.y+first.y}));
        const p=copy(ps),n=p.length;if(n<2)return p;
        const axis=orthogonal(ps),simple=axis?clean(ps):p;
        const a={x:p[0].x+first.x,y:p[0].y+first.y},z={x:p[n-1].x+last.x,y:p[n-1].y+last.y};
        if(!axis){p[0]=a;p[n-1]=z;return p;}
        if(simple.length===2){
            if(horizontal(ps[0],ps[1])){const x=(a.x+z.x)/2;return clean([a,{x,y:a.y},{x,y:z.y},z]);}
            const y=(a.y+z.y)/2;return clean([a,{x:a.x,y},{x:z.x,y},z]);
        }
        const out=copy(simple),end=out.length-1;
        out[0]=a;out[end]=z;
        if(horizontal(simple[0],simple[1]))out[1].y=a.y;else out[1].x=a.x;
        if(horizontal(simple[end-1],simple[end]))out[end-1].y=z.y;else out[end-1].x=z.x;
        return clean(out);
    }
    // Slide on the original attachment face. Add a short outside leg only after
    // reaching its corner, rather than pinning every endpoint to its old pixel.
    function slide(p,q,b){
        if(!b)return {...p};
        const side=face(p,b),out={...p};
        if(side==='left'||side==='right')out.y=Math.max(b.y,Math.min(b.y+b.h,q.y));
        else out.x=Math.max(b.x,Math.min(b.x+b.w,q.x));
        return out;
    }
    function face(p,b){
        return [['left',Math.abs(p.x-b.x)],['right',Math.abs(p.x-b.x-b.w)],
            ['top',Math.abs(p.y-b.y)],['bottom',Math.abs(p.y-b.y-b.h)]].sort((a,z)=>a[1]-z[1])[0][0];
    }
    function join(p,q,b,h){
        if(!b){if(horizontal(p,q)||vertical(p,q))return [p,q];return h?[p,{x:q.x,y:p.y},q]:[p,{x:p.x,y:q.y},q];}
        const side=face(p,b),sign=side==='left'||side==='top'?-1:1;
        if(side==='left'||side==='right'){
            const x=(q.x-p.x)*sign>0?q.x:p.x+sign*18;
            return [p,{x,y:p.y},{x,y:q.y},q];
        }
        const y=(q.y-p.y)*sign>0?q.y:p.y+sign*18;
        return [p,{x:p.x,y},{x:q.x,y},q];
    }
    function attachSegment(original,moved,next,b,h){
        const p=slide(original,moved,b);
        if(!b)return [p,moved,next];
        const side=face(original,b),sign=side==='left'||side==='top'?-1:1;
        if(h&&(side==='left'||side==='right')){
            if(Math.abs(p.y-moved.y)<.001)return [p,next];
            const x=p.x+sign*Math.min(18,Math.max(4,Math.abs(next.x-p.x)/3));
            return [p,{x,y:p.y},{x,y:moved.y},next];
        }
        if(!h&&(side==='top'||side==='bottom')){
            if(Math.abs(p.x-moved.x)<.001)return [p,next];
            const y=p.y+sign*Math.min(18,Math.max(4,Math.abs(next.y-p.y)/3));
            return [p,{x:p.x,y},{x:moved.x,y},next];
        }
        return [p,moved,next];
    }
    function segment(ps,i,delta,boxes){
        const p=copy(ps),a=ps[i],b=ps[i+1];if(!a||!b)return p;
        if(horizontal(a,b)){
            p[i].y+=delta.y;p[i+1].y+=delta.y;
        }else if(vertical(a,b)){
            p[i].x+=delta.x;p[i+1].x+=delta.x;
        }else{p[i].x+=delta.x;p[i].y+=delta.y;p[i+1].x+=delta.x;p[i+1].y+=delta.y;}
        if(i===0)p.splice(0,2,...attachSegment(ps[0],p[0],p[1],boxes&&boxes[0],horizontal(a,b)));
        if(i+1===ps.length-1){
            const end=p.length-1;
            p.splice(end-1,2,...attachSegment(ps[ps.length-1],p[end],p[end-1],boxes&&boxes[1],horizontal(a,b)).reverse());
        }
        return clean(p);
    }
    function bend(ps,i,delta,boxes){
        if(i<=0||i>=ps.length-1)return copy(ps);
        const p=copy(ps),q={x:ps[i].x+delta.x,y:ps[i].y+delta.y};p[i]=q;
        if(!orthogonal(ps))return p;
        const before=horizontal(ps[i-1],ps[i])?{x:ps[i-1].x,y:q.y}:{x:q.x,y:ps[i-1].y};
        const after=horizontal(ps[i],ps[i+1])?{x:ps[i+1].x,y:q.y}:{x:q.x,y:ps[i+1].y};
        if(i===1){
            const a=slide(ps[0],before,boxes&&boxes[0]);
            p.splice(0,i,...join(a,q,boxes&&boxes[0],horizontal(ps[0],ps[1])).slice(0,-1));
        }else p[i-1]=before;
        const qi=p.length-ps.length+i;
        if(i===ps.length-2){
            const z=slide(ps[ps.length-1],after,boxes&&boxes[1]);
            p.splice(qi+1,p.length-qi-1,...join(z,q,boxes&&boxes[1],horizontal(ps[i],ps[i+1])).reverse().slice(1));
        }else p[qi+1]=after;
        return clean(p);
    }
    function endpoint(ps,i,q,b){
        const end=i===0?0:ps.length-1,p=copy(ps);q=outline(q,b);
        if(!orthogonal(ps)){p[end]=q;return p;}
        if(ps.length===2){
            if(b&&face(q,b)!==face(ps[end],b))return clean(end===0?join(q,p[1],b,horizontal(ps[0],ps[1])):join(q,p[0],b,horizontal(ps[0],ps[1])).reverse());
            return follow(ps,end===0?{x:q.x-ps[0].x,y:q.y-ps[0].y}:{x:0,y:0},end?{x:q.x-ps[end].x,y:q.y-ps[end].y}:{x:0,y:0});
        }
        if(end===0)p.splice(0,2,...join(q,p[1],b,horizontal(ps[0],ps[1])));
        else p.splice(end-1,2,...join(q,p[end-1],b,horizontal(ps[end-1],ps[end])).reverse());
        return clean(p);
    }
    function insert(ps,i,q){
        if(!ps[i]||!ps[i+1])return copy(ps);
        const p=copy(ps),a=p[i],b=p[i+1];
        if(!orthogonal(ps)){p.splice(i+1,0,{...q});return p;}
        // A deliberate dogleg gives a straight path an editable bend without
        // converting an orthogonal connection to a diagonal.
        if(horizontal(a,b)){
            const x=Math.max(Math.min(a.x,b.x),Math.min(Math.max(a.x,b.x),q.x));
            p.splice(i+1,0,{x,y:a.y},{x,y:a.y+24},{x:b.x,y:a.y+24});
        }else{
            const y=Math.max(Math.min(a.y,b.y),Math.min(Math.max(a.y,b.y),q.y));
            p.splice(i+1,0,{x:a.x,y},{x:a.x+24,y},{x:a.x+24,y:b.y});
        }
        return clean(p);
    }
    function remove(ps,i){
        if(i<=0||i>=ps.length-1)return copy(ps);
        if(!orthogonal(ps)){const p=copy(ps);p.splice(i,1);return clean(p);}
        // Remove the adjoining dogleg as a pair; never leave a diagonal behind.
        const choices=[];
        for(const j of [i-1,i]){
            if(j<1||j+1>=ps.length-1)continue;
            const p=copy(ps);p.splice(j,2);
            if(p[j]&&!horizontal(p[j-1],p[j])&&!vertical(p[j-1],p[j])){
                p.splice(j,0,horizontal(ps[j-1],ps[j])?{x:p[j].x,y:p[j-1].y}:{x:p[j-1].x,y:p[j].y});
            }
            const compact=clean(p);if(compact.length<ps.length)choices.push(compact);
        }
        if(!choices.length)return copy(ps);
        const length=p=>p.reduce((s,q,j)=>s+(j?Math.hypot(q.x-p[j-1].x,q.y-p[j-1].y):0),0);
        return choices.sort((a,b)=>a.length-b.length||length(a)-length(b))[0];
    }
    function snap(p,ps,tolerance,axes={x:true,y:true}){
        const out={...p},guides=[];
        for(const axis of ['x','y']){
            if(!axes[axis])continue;
            let best=tolerance+.000001,hit=null;
            for(const q of ps){const d=Math.abs(q[axis]-p[axis]);if(d<=best){best=d;hit=q;}}
            if(hit){out[axis]=hit[axis];guides.push({axis,value:hit[axis]});}
        }
        return {point:out,guides};
    }
    function outline(p,b){
        if(!b)return p;
        const x=Math.max(b.x,Math.min(b.x+b.w,p.x)),y=Math.max(b.y,Math.min(b.y+b.h,p.y));
        const candidates=[{x:b.x,y},{x:b.x+b.w,y},{x,y:b.y},{x,y:b.y+b.h}];
        return candidates.sort((a,z)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(z.x-p.x,z.y-p.y))[0];
    }
    function nearest(ps,p){
        let best={index:0,distance:Infinity};
        for(let i=0;i<ps.length-1;i++){const a=ps[i],b=ps[i+1],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);if(d<best.distance)best={index:i,distance:d};}
        return best.index;
    }
    return {copy,clean,orthogonal,follow,segment,bend,endpoint,insert,remove,snap,outline,nearest};
});
