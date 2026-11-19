import { DesktopSheetsOAuth } from './oauth.ts';
import { GoogleSheets } from './client.ts';
export class TeacherSheetsClients {
    private clients = new Map<string, {
        oauth: DesktopSheetsOAuth;
        sheets: GoogleSheets;
    }>();
    private readonly allowlist: string;
    private readonly createOAuth: () => DesktopSheetsOAuth;
    constructor(allowlist: string, createOAuth = () => new DesktopSheetsOAuth()) { this.allowlist = allowlist; this.createOAuth = createOAuth; }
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
