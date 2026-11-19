import { DesktopSheetsOAuth } from './oauth.ts';
import { GoogleSheets } from './client.ts';
import type { SheetsAuth } from './web-oauth.ts';
export class TeacherSheetsClients<A extends SheetsAuth = DesktopSheetsOAuth> {
    private clients = new Map<string, {
        oauth: A;
        sheets: GoogleSheets;
    }>();
    private readonly allowlist: string;
    private readonly createOAuth: () => A;
    constructor(allowlist: string, createOAuth: () => A = () => new DesktopSheetsOAuth() as unknown as A) { this.allowlist = allowlist; this.createOAuth = createOAuth; }
    forTeacher(id: string) {
        let client = this.clients.get(id);
        if (!client) {
            const oauth = this.createOAuth();
            client = { oauth, sheets: new GoogleSheets(oauth, this.allowlist) };
            this.clients.set(id, client);
        }
        return client;
    }
    clear() { this.clients.clear(); }
}
