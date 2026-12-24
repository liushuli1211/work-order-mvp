<template>
  <span class="thinking-label">思考中<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></span>
</template>
<style scoped>
.thinking-label,.dots{display:inline-flex;align-items:center}
.thinking-label{gap:5px;color:#216278;font-weight:600;white-space:nowrap}
.dots{gap:4px;padding-top:7px}
.dots i{width:4px;height:4px;border-radius:50%;background:#228a9c}
@media(prefers-reduced-motion:no-preference){
  .dots i{animation:pulse 1.05s infinite}
  .dots i:nth-child(2){animation-delay:.15s}
  .dots i:nth-child(3){animation-delay:.3s}
  @keyframes pulse{0%,60%,100%{opacity:.36}30%{opacity:1;transform:translateY(-3px)}}
}
</style>
