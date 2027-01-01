/** The address of a page on the site it is published on. The router names its pages without the folder (`base`) in which the app lies there. */
export const addressOf = (path: string, base = "") => { const folder = base.replace(/^\/+|\/+$/g, ""); return (folder && "/" + folder) + path; };
