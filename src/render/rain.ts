// Indices need exact binary fractions in the negative rain-material range (-2, -1].
export const RAIN_SEEDS=124, BASE_RAIN=90, RAIN_INDEX_SCALE=128;
export const rainPlacement=`
     float index=(-tint.a-1.)*${RAIN_INDEX_SCALE}.;
     if(index>=${BASE_RAIN}.+${RAIN_SEEDS-BASE_RAIN}.*clamp(weather,0.,1.)){gl_Position=vec4(2.,2.,2.,1.);return;}
     const float span=22.,height=11.;
     float fall=fract(b.w+clock*.86);
     float slope=.06+1.12*smoothstep(.24,.72,weather);
     // A fall of dy shifts the center by slope*dy downwind. The exact
     // opposite shear on positive local height aligns the trailing tip.
     origin.x=fract(a.w+fall*(height/span)*slope)*span-span*.5;
     origin.y=(1.-fall)*height;
     local.x-=local.y*slope;
     norm.y+=norm.x*slope;
     pigment.a=0.;
`;
