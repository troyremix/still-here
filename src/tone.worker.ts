import { warm } from './tone'
self.onmessage = ({ data }: { data: { id: number; pixels: Uint8ClampedArray<ArrayBuffer> } }) => {
  warm(data.pixels)
  self.postMessage(data, { transfer: [data.pixels.buffer] })
}
