<script setup lang="ts">
import {useId} from 'vue'
defineProps<{large?:boolean}>()
const uid='spark-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
const paint=(n:string)=>'url(#'+uid+n+')'
</script>

<template>
  <svg class="spark" v-if="!large" aria-hidden="true" viewBox="0 0 32 32" fill="none">
    <defs>
      <linearGradient :id="uid+'m'" x1="0" x2=".85" y1=".12" y2=".88">
        <stop stop-color="#23caba"/><stop offset=".54" stop-color="#0093ae"/><stop offset="1" stop-color="#4564d9"/>
      </linearGradient>
    </defs>
    <path d="M12.5 4.8q.45-1.6 1.45 0C16.1 12.6 18 14.6 25.8 17q1.7.7 0 1.5c-7.5 2-10 4.5-11.85 11.9q-.8 1.6-1.5 0C10.35 23 8.5 20.6 1 18.55q-1.6-.8 0-1.55C8.8 14.7 10.5 12.9 12.5 4.8Z" :fill="paint('m')"/>
    <path d="M25 0c1.4 5.2 1.9 5.8 7 7.1-5.1 1.4-5.7 2-7 7.2-1.4-5.2-2-5.8-7-7.2 5-1.3 5.6-1.9 7-7.1Z" fill="#26beb8"/>
  </svg>
  <svg class="orb" v-else aria-hidden="true" viewBox="0 0 154 122" fill="none">
    <defs>
      <radialGradient :id="uid+'base'" cx=".34" cy=".12" r=".94">
        <stop stop-color="#d1fff7"/><stop offset=".38" stop-color="#4de2db"/>
        <stop offset=".75" stop-color="#12a1c7"/><stop offset=".96" stop-color="#6582ed"/><stop offset="1" stop-color="#aed9fe"/>
      </radialGradient>
      <linearGradient :id="uid+'ribbon'" x1=".16" y1=".02" x2=".87" y2=".88">
        <stop stop-color="#fff" stop-opacity=".94"/><stop offset=".32" stop-color="#67f8ed" stop-opacity=".8"/>
        <stop offset=".67" stop-color="#00a3bf" stop-opacity=".32"/><stop offset="1" stop-color="#2269d3"/>
      </linearGradient>
      <linearGradient :id="uid+'wave'" x1="0" y1=".48" x2=".98" y2=".12">
        <stop stop-color="#5172df"/><stop offset=".42" stop-color="#397ce0"/><stop offset=".83" stop-color="#9de6fa" stop-opacity=".78"/>
        <stop offset="1" stop-color="#fff"/>
      </linearGradient>
      <linearGradient :id="uid+'light'" x1=".18" x2=".77" y1="0" y2=".94">
        <stop stop-color="#fff"/><stop offset=".58" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#ccf5ff"/>
      </linearGradient>
      <radialGradient :id="uid+'s'"><stop stop-color="#428bbe" stop-opacity=".24"/><stop offset="1" stop-color="#69d6f0" stop-opacity="0"/></radialGradient>
      <clipPath :id="uid+'clip'"><circle cx="77" cy="57" r="41"/></clipPath>
    </defs>
    <ellipse cx="77" cy="112" rx="41" ry="6.5" :fill="paint('s')"/>
    <g class="core">
      <g :clip-path="paint('clip')">
        <circle cx="77" cy="57" r="41" :fill="paint('base')"/>
        <path d="M35 79C30 46 54 16 76 21c-31 19 11 68 40 39-6 47-67 51-81 19Z" :fill="paint('ribbon')"/>
        <path d="M36 49C39 24 73 7 93 19c21 11 27 51-4 72 11-25-4-56-24-57-9-1-22 2-29 15Z" :fill="paint('ribbon')"/>
        <path d="M25 57c19 21 40 22 61 12 15-7 21-21 28-34 20 33-6 68-36 69-27 0-46-14-53-47Z" :fill="paint('wave')"/>
        <path d="M33 62c25 27 68 21 85-24-3 31-23 46-46 47-23 2-36-10-39-23Z" :fill="paint('light')" opacity=".82"/>
        <path d="M42 76C31 36 76 6 103 30 86 18 57 23 46 44c-5 9-6 21-4 32Z" fill="#fff" opacity=".58"/>
        <ellipse cx="65" cy="32" rx="17" ry="5.2" transform="rotate(-22 65 32)" fill="#fff" opacity=".37"/>
        <circle cx="77" cy="57" r="40" :stroke="paint('light')" stroke-width="2"/>
        <path d="M76 31c3 14 7 19 21 22-14 4-18 8-21 22-4-14-8-18-22-22 14-3 18-8 22-22Z" fill="#fff"/>
        <path d="M94 29q1.2 7 8 8-6.8 1.5-8 8-1.4-6.5-8-8 6.6-1 8-8Z" fill="#fff"/>
      </g>
      <path d="M121 23c1.7 7.8 3.2 9.4 11 11-7.8 1.9-9.3 3.4-11 11-1.8-7.6-3.3-9.1-11-11 7.7-1.6 9.2-3.2 11-11Z" fill="#1ec7c1"/>
      <path d="M25 56c1.6 6.9 2.4 7.6 9 9-6.6 1.5-7.4 2.3-9 9-1.5-6.7-2.3-7.5-9-9 6.7-1.4 7.5-2.1 9-9Z" fill="#6b9deb"/>
      <circle cx="39" cy="28" r="2.8" fill="#4edcd2"/>
      <circle cx="120" cy="82" r="3" fill="#95bdff"/>
    </g>
  </svg>
</template>
<style scoped>
.spark{display:inline-block;flex:none;width:1em;height:1em;vertical-align:-.12em}
.orb{display:block;width:var(--orb-width,132px);height:auto;margin:0 auto;overflow:visible}
@media(prefers-reduced-motion:no-preference){
  .core{animation:float-light 6s ease-in-out infinite}
  @keyframes float-light{0%,100%{transform:translateY(1px)}50%{transform:translateY(-3px)}}
}
</style>
