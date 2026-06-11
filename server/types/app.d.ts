import type { Server } from 'socket.io'

declare module 'express-serve-static-core' {
  interface Application {
    get(name: 'io'): Server
  }
}
