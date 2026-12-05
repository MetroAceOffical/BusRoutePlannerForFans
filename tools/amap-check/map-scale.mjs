// Keep labels legible in a city overview and limit crowding at street level.
export function mapOverlayScale(zoom){
 return Math.max(0.74,Math.min(1.6,2**((zoom-14)/8)));
}

export function sampleOverlayScale(zoom){
 return Math.min(1.6,Math.sqrt(zoom));
}
