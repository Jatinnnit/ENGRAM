// A projected stack of memory surfaces with a fine mesh on the upper plane.
export function Layers() {
  return <svg className="layers" viewBox="0 0 440 270" aria-hidden="true">
    <defs>
      <linearGradient id="plane" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#a789ff" stopOpacity=".8"/><stop offset=".55" stopColor="#6132ce" stopOpacity=".52"/><stop offset="1" stopColor="#2a1656" stopOpacity=".95"/>
      </linearGradient>
      <linearGradient id="edge">
        <stop stopColor="#8554fa"/><stop offset=".5" stopColor="#d1bafa"/><stop offset="1" stopColor="#8157f8"/>
      </linearGradient>
      <pattern id="mesh" width="12" height="12" patternUnits="userSpaceOnUse">
        <path d="M0 12V0H12" fill="none" stroke="#cdbaff" strokeWidth=".8" opacity=".5"/>
      </pattern>
      <radialGradient id="halo"><stop stopColor="#783eed" stopOpacity=".35"/><stop offset="1" stopColor="#6a31ec" stopOpacity="0"/></radialGradient>
    </defs>
    <ellipse cx="220" cy="142" rx="205" ry="132" fill="url(#halo)"/>
    <g stroke="#9672dd" fill="none" opacity=".55" strokeWidth=".8">
      <ellipse cx="220" cy="138" rx="205" ry="66" strokeDasharray="3 6" transform="rotate(-17 220 138)"/>
      <ellipse cx="220" cy="138" rx="175" ry="88" transform="rotate(15 220 138)"/>
      <path d="M18 147h50l55-32M315 178l61-35h53M117 43l52 30M287 204l57 33"/>
    </g>
    {[0,1,2,3].map(i=><g key={i} transform={`translate(220 ${184-i*29}) matrix(1 .5 -1 .5 0 0)`}>
      <rect x="-69" y="-69" width="138" height="138" rx="14" transform="translate(5 5)" fill="#43208c" stroke="#8250ed"/>
      <rect x="-69" y="-69" width="138" height="138" rx="14" fill="url(#plane)" stroke="url(#edge)" strokeWidth="1.5"/>
      <rect x="-69" y="-69" width="138" height="138" rx="14" fill="url(#mesh)" opacity={i===3?1:.44}/>
    </g>)}
    <g fill="#d7c9ff">
      {[[34,147],[78,87],[118,43],[344,237],[392,143],[360,51],[221,166],[110,208],[52,210],[313,33],[383,190],[169,75],[256,100]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i<6?3:1.6}/>)}
    </g>
  </svg>
}
