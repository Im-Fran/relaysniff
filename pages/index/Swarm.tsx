import { useEffect, useRef } from 'react'
import { CATEGORIES, type Category } from '../../lib/index.ts'

type Word = [text: string, color: '--muted' | `--${Category}`]

const POINTS = 5000
const WIDTH = 800
const HEIGHT = 240

/** Thousands of points spelling the categories at rest and the verdict after a check. Decorative. */
export function Swarm({ idle, result, none }: { idle: string[]; result?: Category[]; none: string }) {
  const host = useRef<HTMLDivElement>(null)
  const words = useRef<() => Word[] | null>(() => null)
  words.current = () => (result ? (result.length ? result.map((c): Word => [c.toUpperCase(), `--${c}`]) : [[none, '--muted']]) : null)
  const loop = useRef(idle)
  loop.current = idle

  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    start(host.current!, () => words.current(), () => loop.current).then((dispose) => {
      if (gone) dispose?.()
      else stop = dispose
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [])

  return <div className="swarm" ref={host} aria-hidden="true" />
}

async function start(host: HTMLElement, verdict: () => Word[] | null, idle: () => string[]) {
  // three.js is only downloaded on the home page, after the text is painted.
  const THREE = await import('three')
  await document.fonts.load('700 40px "Sora Variable"').catch(() => {})

  let renderer: InstanceType<typeof THREE.WebGLRenderer>
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch {
    host.hidden = true
    return
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.append(renderer.domElement)

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
  // Spread wide but shallow: points close to the camera would look huge.
  const position = new Float32Array(POINTS * 3).map((_, i) => (Math.random() - 0.5) * (i % 3 === 2 ? 4 : 20))
  const color = new Float32Array(POINTS * 3)
  const goal = new Float32Array(POINTS * 3)
  const tint = new Float32Array(POINTS * 3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  const material = new THREE.PointsMaterial({ size: 0.09, vertexColors: true })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  scene.add(points)

  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const pen = canvas.getContext('2d', { willReadFrequently: true })!

  // `light-dark()` only resolves on a color property, not by reading the variable.
  const probe = document.createElement('span')
  host.append(probe)
  const themeColor = (name: string) => {
    probe.style.color = `var(${name})`
    return new THREE.Color().setStyle(getComputedStyle(probe).color)
  }

  function write(words: Word[]) {
    pen.clearRect(0, 0, WIDTH, HEIGHT)
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    words.forEach(([text], row) => {
      let size = 210 / words.length
      pen.font = `700 ${size}px "Sora Variable", sans-serif`
      size *= Math.min(1, (WIDTH - 20) / pen.measureText(text).width)
      pen.font = `700 ${size}px "Sora Variable", sans-serif`
      pen.fillStyle = `rgb(${row},0,0)` // the red channel remembers which line each pixel belongs to
      pen.fillText(text, WIDTH / 2, (HEIGHT / words.length) * (row + 0.5))
    })
    const pixels = pen.getImageData(0, 0, WIDTH, HEIGHT).data
    const spots: [number, number, number][] = []
    for (let y = 0; y < HEIGHT; y += 3)
      for (let x = 0; x < WIDTH; x += 3) if (pixels[(y * WIDTH + x) * 4 + 3]! > 200) spots.push([x, y, pixels[(y * WIDTH + x) * 4]!])
    if (!spots.length) return
    const colors = words.map(([, name]) => themeColor(name))
    for (let i = 0; i < POINTS; i++) {
      const [x, y, row] = spots[Math.floor((i / POINTS) * spots.length)]!
      goal.set([(x - WIDTH / 2) / 62 + (Math.random() - 0.5) * 0.05, (HEIGHT / 2 - y) / 62 + (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.25], i * 3)
      const c = colors[row] ?? colors[0]!
      tint.set([c.r, c.g, c.b], i * 3)
    }
  }

  const pointer = new THREE.Vector2(99, 99)
  const move = (e: PointerEvent) => {
    const box = host.getBoundingClientRect()
    pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1)
  }
  const leave = () => pointer.set(99, 99)
  host.addEventListener('pointermove', move)
  host.addEventListener('pointerleave', leave)

  const half = Math.tan(THREE.MathUtils.degToRad(20))
  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host
    if (!clientWidth || !clientHeight) return
    renderer.setSize(clientWidth, clientHeight, false)
    camera.aspect = clientWidth / clientHeight
    camera.position.z = Math.max(9, 7 / (half * camera.aspect))
    camera.updateProjectionMatrix()
    // On narrow screens the camera moves back: points grow so they stay visible.
    material.size = 0.09 * Math.max(1, camera.position.z / 11)
  })
  resize.observe(host)

  let drawn = ''
  let last = 0
  renderer.setAnimationLoop((ms) => {
    // Elapsed 60 Hz frames: the animation lasts the same at 30, 60 or 120 Hz.
    const frames = Math.min((ms - last) / (1000 / 60), 30)
    last = ms
    const ease = (k: number) => (still ? 1 : 1 - (1 - k) ** frames)
    const cycle = idle()
    const step = still ? 0 : Math.floor(ms / 2600) % cycle.length
    const words = verdict() ?? [[cycle[step]!, `--${CATEGORIES[step]!}`] as Word]
    // Colors change with the theme: the background color is the signal.
    const key = `${words.join()}|${getComputedStyle(document.body).backgroundColor}`
    if (key !== drawn) {
      drawn = key
      write(words)
    }

    const reach = half * camera.position.z
    const mx = pointer.x > 2 ? 999 : pointer.x * reach * camera.aspect
    const my = pointer.x > 2 ? 999 : pointer.y * reach
    for (let i = 0; i < POINTS * 3; i += 3) {
      const dx = position[i]! - mx
      const dy = position[i + 1]! - my
      const near = Math.max(0, 1 - Math.hypot(dx, dy) / 1.4)
      const speed = ease(0.03 + (i % 97) / 1600)
      const push = still ? 0 : near * 0.12
      position[i]! += (goal[i]! - position[i]!) * speed + dx * push
      position[i + 1]! += (goal[i + 1]! - position[i + 1]!) * speed + dy * push
      position[i + 2]! += (goal[i + 2]! - position[i + 2]!) * speed
      for (let j = i; j < i + 3; j++) color[j]! += (tint[j]! - color[j]!) * ease(0.08)
    }
    geometry.attributes.position!.needsUpdate = geometry.attributes.color!.needsUpdate = true
    renderer.render(scene, camera)
  })

  return () => {
    renderer.setAnimationLoop(null)
    resize.disconnect()
    host.removeEventListener('pointermove', move)
    host.removeEventListener('pointerleave', leave)
    geometry.dispose()
    material.dispose()
    renderer.dispose()
    renderer.domElement.remove()
    probe.remove()
  }
}
