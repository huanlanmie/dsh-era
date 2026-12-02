/**
 * The one host face dsh-era reaches without a published type: the web runtime's trust list
 * (`ctx.get('webRuntime')`). Every other service (webServer, tools, settings) is typed by its own
 * package, imported for types in the module that uses it.
 */
export interface EraWebRuntime {
    /** Non-loopback authorities this deployment serves; the `/api` gateway fence derives from it. */
    trustedHosts: readonly string[];
}
