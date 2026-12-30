import { useRef } from 'react'
import type { Messages } from './messages'

const profiles = [
  ['GitHub', 'https://github.com/jcesarperez'],
  ['LinkedIn', 'https://www.linkedin.com/in/juliocesarperezarques/'],
  ['X', 'https://x.com/jcesarperez'],
  ['Bluesky', 'https://bsky.app/profile/jcesarperez.bsky.social'],
  ['Substack', 'https://jcesarperez.substack.com/'],
]

export function About({ message }: { message: Messages }) {
  const dialog = useRef<HTMLDialogElement>(null)

  return <>
    <button className="about-button" onClick={() => dialog.current?.showModal()}>{message.about}</button>
    <dialog className="about-dialog" ref={dialog} aria-labelledby="about-title" closedby="any">
      <header>
        <h2 id="about-title">{message.aboutTitle}</h2>
        <button className="icon-button" aria-label={message.close} onClick={() => dialog.current?.close()}>×</button>
      </header>
      <div className="about-content">
        <p>{message.aboutIntro}</p>
        <p><b>{message.freeTitle}.</b> {message.freeDescription}</p>
        <p><b>{message.ownDataTitle}.</b> {message.ownDataDescription}</p>
        <p>{message.aboutRefresh}</p>
        <p>{message.aboutSma}</p>
        <h3>{message.trend}</h3>
        <strong>{message.closingPrice} → SMA 10 → SMA 50 → SMA 200</strong>
        <p>{message.aboutTrend}</p>
        <dl>
          <dt>+3</dt><dd>{message.strongBullish}</dd>
          <dt>+1, +2</dt><dd>{message.bullish}</dd>
          <dt>0</dt><dd>{message.neutral}</dd>
          <dt>−1, −2</dt><dd>{message.bearish}</dd>
          <dt>−3</dt><dd>{message.strongBearish}</dd>
        </dl>
        <h3>{message.signal}</h3>
        <p>{message.aboutSignal}</p>
        <ul>
          <li>{message.alignedBuy}</li>
          <li>{message.alignedSell}</li>
          <li>{message.mixedOrEqual}</li>
        </ul>
        <p>{message.aboutMissing}</p>
        <div className="about-author">
          <p>{message.aboutAuthor} Julio César Pérez Arqués</p>
          <div>{profiles.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}</div>
        </div>
      </div>
    </dialog>
  </>
}
