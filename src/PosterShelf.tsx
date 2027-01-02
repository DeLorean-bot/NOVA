import type {ReactNode} from 'react'
import { MoviePoster } from './MoviePoster'
import { PosterHover } from './PosterHover'
import type {Movie} from './types'
import './poster-shelf.css'

export function ShelfTitle({movie,open,caption,action,kind,hint}:{
  movie:Movie;open:(movie:Movie)=>void;caption:ReactNode;action?:ReactNode;kind:string;hint?:string
}){
  return <article className="shelf-title">
    <button type="button" className={'shelf-open '+kind} onClick={()=>open(movie)}>
      <span className="shelf-art">
        <MoviePoster movie={movie} thumbnail decorative/>
        <span className="shelf-caption">{caption}</span>
        <PosterHover/>
      </span>
      <b title={movie.title}>{movie.title}</b>
    </button>
    {action}
    {hint&&<p className="shelf-hint">{hint}</p>}
  </article>
}
