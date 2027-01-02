import { Button as GlassButton } from 'glisse'
import { t } from './i18n'
import { ThumbUp, ThumbDown, EyeOff } from './icons'
import type { FilmOpinion, Movie, Taste } from './types'
export function OpinionButtons({movie,taste,rate}:{movie:Movie;taste:Taste;rate:(m:Movie,a:FilmOpinion)=>void}) {
  const options = [
    {action:'like', list:'liked', label:t("Нравится"), Icon:ThumbUp},
    {action:'dislike', list:'disliked', label:t("Не нравится"), Icon:ThumbDown},
    {action:'hide', list:'hidden', label:t("Не предлагать"), Icon:EyeOff},
  ] as const
  return <div className="film-opinions" role="group" aria-label={t("Ваша оценка")}>
    {options.map(({action,list,label,Icon}) => {
      const pressed = taste[list].some(m => m.id === movie.id)
      return <span key={action}>
        <GlassButton type="button" className="quiet-button" aria-label={label}
          aria-pressed={pressed} onClick={() => rate(movie,action)}>
          <Icon size={18} aria-hidden="true"/>{action === 'hide' && label}
        </GlassButton>
        {action !== 'hide' && <span role="tooltip">{label}</span>}
      </span>
    })}
  </div>
}
