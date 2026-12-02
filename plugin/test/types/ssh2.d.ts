// Minimal typing for the test-only ssh server of `sshpassword.test.ts` (ssh2 ships no types,
// and the production code never imports it).
declare module 'ssh2' {
  export class Server {
    constructor(options: { hostKeys: Array<string | Buffer> }, connectionListener?: (client: any) => void)
    listen(port: number, host: string, callback?: () => void): void
    address(): { port: number }
    close(callback?: () => void): void
  }
}
