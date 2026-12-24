/** Responsive WebP sources for a site image. Each image has a full-size .webp and a 640 px wide -640.webp next to it. */
export function webp(src: string, fullWidth: number): { src: string; srcSet: string } {
  const stem = src.replace(/\.(jpe?g|png|webp)$/i, '')
  return { src: `${stem}.webp`, srcSet: `${stem}-640.webp 640w, ${stem}.webp ${fullWidth}w` }
}
