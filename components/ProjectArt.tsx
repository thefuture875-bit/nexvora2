const art:Record<string,string>={
 orbita:'M20 60a40 18 0 1 0 80 0a40 18 0 1 0-80 0M48 60a12 12 0 1 0 24 0a12 12 0 1 0-24 0',
 moduform:'M28 28h28v28H28zM64 28h28v28H64zM28 64h28v28H28zM72 72h28v28H72z',
 nexflow:'M10 48h24v24H10zM34 60h14M48 48h24v24H48zM72 60h14M86 48h24v24H86z'};

/**
 * The art in a work's frame. A real screenshot, when the entry has one, and the
 * geometric mark otherwise: a new entry never looks broken before its image
 * arrives.
 */
export default function ProjectArt({slug,image,alt}:{slug:string;image?:string|null;alt?:string}){
  if(image){
    /* eslint-disable-next-line @next/next/no-img-element */
    return <img className="project-image" src={image} alt={alt ?? ''} loading="lazy" decoding="async" />;
  }
  return <svg viewBox="0 0 120 120" width="70%" aria-hidden="true"><path d={art[slug]} fill="none" stroke="currentColor" strokeWidth="3"/></svg>;
}
