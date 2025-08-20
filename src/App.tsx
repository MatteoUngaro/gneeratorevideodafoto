import { ChangeEvent, useCallback, useMemo, useRef, useState } from 'react'
import './App.css'

type TransitionName =
  | 'fade'
  | 'slideleft'
  | 'slideright'
  | 'wipeleft'
  | 'wiperight'

function App() {
  const [images, setImages] = useState<File[]>([])
  const [audio, setAudio] = useState<File | null>(null)
  const [secondsPerPhoto, setSecondsPerPhoto] = useState<number>(3)
  const [transition, setTransition] = useState<TransitionName>('fade')
  const [isProcessing, setIsProcessing] = useState(false)
  const [progressMsg, setProgressMsg] = useState<string>('')
  const [videoUrl, setVideoUrl] = useState<string | null>(null)

  const canCreate = useMemo(() => {
    return images.length > 0 && secondsPerPhoto > 0 && !isProcessing
  }, [images.length, secondsPerPhoto, isProcessing])

  const handleImages = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length === 0) return
    setImages(files)
    setVideoUrl(null)
  }, [])

  const handleAudio = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = (e.target.files && e.target.files[0]) || null
    setAudio(file)
    setVideoUrl(null)
  }, [])

  const loadImage = (file: File) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = url
    })

  const drawContain = (
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    cw: number,
    ch: number,
  ) => {
    const iw = (img as any).width
    const ih = (img as any).height
    const scale = Math.min(cw / iw, ch / ih)
    const w = iw * scale
    const h = ih * scale
    const dx = (cw - w) / 2
    const dy = (ch - h) / 2
    ctx.drawImage(img, dx, dy, w, h)
  }

  const createVideo = useCallback(async () => {
    if (images.length === 0) return
    setIsProcessing(true)
    setProgressMsg('Preparazione...')
    setVideoUrl(null)

    const fps = 30
    const width = 1280
    const height = 720
    const seconds = Math.max(0.5, Number(secondsPerPhoto) || 3)
    const transitionDuration = Math.min(1.0, Math.max(0.2, seconds / 3))

    try {
      // Precarica immagini
      const imgs = await Promise.all(images.map((f) => loadImage(f)))

      // Canvas e stream
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      const videoStream = (canvas as HTMLCanvasElement).captureStream(fps)

      // Audio (opzionale)
      let combinedStream: MediaStream = videoStream
      let audioCtx: AudioContext | null = null
      let sourceNode: AudioBufferSourceNode | null = null
      if (audio) {
        audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)()
        const buf = await audio.arrayBuffer()
        const audioBuffer = await audioCtx.decodeAudioData(buf)
        sourceNode = audioCtx.createBufferSource()
        sourceNode.buffer = audioBuffer
        const dest = audioCtx.createMediaStreamDestination()
        sourceNode.connect(dest)
        combinedStream = new MediaStream([
          videoStream.getVideoTracks()[0],
          dest.stream.getAudioTracks()[0],
        ])
      }

      // MediaRecorder
      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
      const mimeType = mimeCandidates.find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || 'video/webm'
      const recorder = new MediaRecorder(combinedStream, { mimeType })
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data)
      }
      const recordingDone = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }))
      })

      // Timeline
      const totalMs = images.length * seconds * 1000
      const frameInterval = 1000 / fps
      const startMs = performance.now()

      recorder.start(Math.max(100, frameInterval * 5))
      if (sourceNode && audioCtx) {
        await audioCtx.resume()
        sourceNode.start(0)
      }

      const render = () => {
        const now = performance.now()
        const elapsed = Math.min(now - startMs, totalMs)
        const slide = Math.min(Math.floor(elapsed / (seconds * 1000)), images.length - 1)
        const within = (elapsed - slide * seconds * 1000) / 1000
        const nextIdx = Math.min(slide + 1, images.length - 1)

        ctx.fillStyle = 'black'
        ctx.fillRect(0, 0, width, height)

        const doTransition = within >= (seconds - transitionDuration) && slide < images.length - 1
        if (doTransition) {
          const x = Math.min(1, (within - (seconds - transitionDuration)) / transitionDuration)
          if (transition === 'fade') {
            ctx.globalAlpha = 1 - x
            drawContain(ctx, imgs[slide], width, height)
            ctx.globalAlpha = x
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.globalAlpha = 1
          } else if (transition === 'slideleft') {
            const offset = Math.round(x * width)
            ctx.save()
            ctx.translate(-offset, 0)
            drawContain(ctx, imgs[slide], width, height)
            ctx.restore()
            ctx.save()
            ctx.translate(width - offset, 0)
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.restore()
          } else if (transition === 'slideright') {
            const offset = Math.round(x * width)
            ctx.save()
            ctx.translate(offset, 0)
            drawContain(ctx, imgs[slide], width, height)
            ctx.restore()
            ctx.save()
            ctx.translate(-width + offset, 0)
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.restore()
          } else if (transition === 'wipeleft') {
            const w = Math.round(x * width)
            drawContain(ctx, imgs[slide], width, height)
            ctx.save()
            ctx.beginPath()
            ctx.rect(width - w, 0, w, height)
            ctx.clip()
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.restore()
          } else if (transition === 'wiperight') {
            const w = Math.round(x * width)
            drawContain(ctx, imgs[slide], width, height)
            ctx.save()
            ctx.beginPath()
            ctx.rect(0, 0, w, height)
            ctx.clip()
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.restore()
          } else {
            // Fallback a fade
            ctx.globalAlpha = 1 - x
            drawContain(ctx, imgs[slide], width, height)
            ctx.globalAlpha = x
            drawContain(ctx, imgs[nextIdx], width, height)
            ctx.globalAlpha = 1
          }
        } else {
          drawContain(ctx, imgs[slide], width, height)
        }

        const pct = Math.round((elapsed / totalMs) * 100)
        setProgressMsg(`Elaborazione: ${pct}%`)

        if (elapsed < totalMs) {
          // Allinea al frame rate
          const drift = (performance.now() - now)
          const delay = Math.max(0, frameInterval - drift)
          setTimeout(() => requestAnimationFrame(render), delay)
        } else {
          recorder.stop()
          if (sourceNode) sourceNode.stop(0)
        }
      }

      requestAnimationFrame(render)

      const blob = await recordingDone
      const url = URL.createObjectURL(blob)
      setVideoUrl(url)
      setProgressMsg('Pronto!')
    } catch (error: any) {
      console.error(error)
      setProgressMsg(`Errore: ${error?.message || 'impossibile generare il video'}`)
    } finally {
      setIsProcessing(false)
    }
  }, [images, audio, secondsPerPhoto, transition])

  return (
    <div className="container">
      <h1>Generatore Video da Foto</h1>
      <p className="subtitle">Carica le immagini, scegli i parametri, aggiungi (opzionale) una canzone e genera un MP4 scaricabile.</p>

      <div className="panel">
        <div className="field">
          <label>Foto (in ordine di selezione)</label>
          <input type="file" accept="image/*" multiple onChange={handleImages} />
          {images.length > 0 && (
            <div className="hint">{images.length} foto selezionate</div>
          )}
        </div>

        <div className="field">
          <label>Canzone di sottofondo (opzionale)</label>
          <input type="file" accept="audio/*" onChange={handleAudio} />
          {audio && <div className="hint">{audio.name}</div>}
        </div>

        <div className="grid">
          <div className="field">
            <label>Secondi per foto</label>
            <input
              type="number"
              min={0.5}
              step={0.1}
              value={secondsPerPhoto}
              onChange={(e) => setSecondsPerPhoto(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label>Effetto transizione</label>
            <select value={transition} onChange={(e) => setTransition(e.target.value as TransitionName)}>
              {(
                [
                  'fade',
                  'slideleft',
                  'slideright',
                  'wipeleft',
                  'wiperight',
                  'circleopen',
                  'circleclose',
                  'dissolve',
                  'pixelize',
                  'radial',
                ] as TransitionName[]
              ).map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <button className="primary" disabled={!canCreate} onClick={createVideo}>
          {isProcessing ? 'Elaborazione...' : 'Crea video'}
        </button>

        {progressMsg && (
          <div className="progress">{progressMsg}</div>
        )}
      </div>

      {videoUrl && (
        <div className="result">
          <video src={videoUrl} controls width={720} />
          <div className="actions">
            <a className="secondary" href={videoUrl} download={`slideshow.mp4`}>
              Scarica MP4
            </a>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
