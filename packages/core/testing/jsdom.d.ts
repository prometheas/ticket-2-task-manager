// jsdom ships no types. This declares only what the kit uses, without pulling in Node's globals.
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string);
    readonly window: { readonly document: Document };
  }
}
