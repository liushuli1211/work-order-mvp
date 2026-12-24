<script setup lang="ts">
// Local vector drawing, with repeating facade bays and bridge cables.
const skyline=Array.from({length:52},(_,i)=>({
  x:i*16-5,w:12+(i*17%14),h:26+(i*37%95)
}))
const towers=[[0,98,52],[56,173,41],[108,134,56],[171,101,42],[253,88,68],[326,143,48],[380,117,47],[581,98,65],[652,177,37],[694,139,46],[746,211,68]]
const corn=(t:number)=>39+15*Math.sin(Math.PI*t)-3*t
const rib=(i:number)=>{
  const a=(i-7)/7
  return Array.from({length:13},(_,k)=>{
    const t=k/12
    return (k?'L':'M')+(509+corn(t)*a+8*Math.sin(Math.PI*t))+' '+(69+293*t+10*(1-a*a))
  }).join(' ')
}
</script>
<template>
  <svg class="sky" viewBox="0 0 800 500" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="facade" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#ffece7" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/>
      </linearGradient>
      <linearGradient id="river">
        <stop stop-color="#fff" stop-opacity="0"/><stop offset=".44" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity=".35"/>
      </linearGradient>
      <pattern id="windows" width="6" height="10" patternUnits="userSpaceOnUse">
        <path d="M0 2h2v5H0z" fill="#fff" fill-opacity=".3"/>
      </pattern>
      <radialGradient id="spark">
        <stop stop-color="#fff" stop-opacity=".92"/><stop offset="1" stop-color="#ffddaf" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <g stroke="white" stroke-width=".9" stroke-opacity=".24">
      <path d="M-80 259 Q300 83 500 185T880 78M-120 351Q160 252 237 197T559 124T840 32" stroke-dasharray="5 7"/>
      <circle v-for="i in 3" :key="i" cx="510" cy="317" :r="225+38*i" stroke-opacity=".4" stroke-width=".48"/>
    </g>
    <g v-for="[x,y] in [[98,191],[237,197],[385,118],[653,195],[726,120]]" :key="x">
      <circle :cx="x" :cy="y" r="10" fill="url(#spark)"/>
      <circle :cx="x" :cy="y" r="2.6" fill="white"/>
    </g>
    <g fill="#ffebd9" opacity=".17"><rect v-for="(b,i) in skyline" :key="i" :x="b.x" :y="365-b.h" :width="b.w" :height="b.h"/></g>
    <g stroke="#fff" stroke-opacity=".7">
      <g v-for="[x,h,w] in towers" :key="x" :transform="'translate('+x+' '+(365-h)+')'" stroke-width=".9">
        <path :d="'M0 '+h+'V8L'+w*.4+' 0L'+w+' 9V'+h" fill="url(#facade)"/>
        <path :d="'M'+w*.4+' 0V'+h"/>
        <rect x="2" y="11" :width="w-3" :height="h-12" fill="url(#windows)" stroke="none"/>
        <path v-for="i in Math.floor(h/28)" :key="i" :d="'M0 '+i*27+'l'+w*.4+' -5 '+w*.6+' 6'" opacity=".6"/>
      </g>
      <g transform="translate(228 357)" stroke-width="1.3">
        <path d="M-47 0Q-7-63-10-151L-23-170-14-194H14L23-170 10-151Q7-63 47 0M0-194V-263M-4-194V-232H4V-194M-16-151H16M-24-170H24M-20-178H20" fill="url(#facade)"/>
        <path d="M-9-150 24 0M9-150-24 0M-28-18 13-74-13-113 8-148M28-18-13-74 13-113-8-148M-19-39H19"/>
      </g>
      <path v-for="i in 15" :key="i" :d="rib(i-1)" stroke-width=".95"/>
      <g v-for="i in 49" :key="i" :transform="'translate('+(509+8*Math.sin((i-1)*Math.PI/48))+' '+(69+(i-1)*293/48)+')'">
        <path :d="'M-'+corn((i-1)/48)+' 0Q0 20 '+corn((i-1)/48)+' 0'" stroke-width="1.05"/>
      </g>
      <ellipse cx="509" cy="69" rx="39" ry="10" fill="#fff" fill-opacity=".12"/>
      <ellipse cx="509" cy="65" rx="33" ry="8"/>
      <path d="M478 64V52Q507 43 540 52V64M486 50V43Q507 37 532 43V50M480 75Q505 94 540 76" />
      <path d="M300 362Q326 284 451 312L559 358H288ZM330 336Q387 322 481 338M305 350H521" fill="url(#facade)"/>
      <path v-for="i in 21" :key="i" :d="'M'+(335+i*5)+' 328l-12 31'" opacity=".65"/>
      <path d="M0 366H800M0 371H800"/>
    </g>
    <g stroke="url(#river)">
      <path v-for="i in 27" :key="i" :d="'M-80 '+(419+i*5)+'Q190 '+(284+i*3)+' 450 '+(387+1.7*i)+'T880 '+(265+6*i)" stroke-width=".9" opacity=".66"/>
      <path v-for="i in 14" :key="i" :d="'M-80 '+(339+i*5)+'Q260 '+(510+i*4)+' 615 '+(357+i*2)+'T925 354'" stroke-width=".8"/>
    </g>
    <path d="M-20 453Q228 312 470 412T849 317" stroke="#ffe4d4" stroke-width="2"/>
  </svg>
</template>
