import { MetaError } from "@/lib/meta/client";
import { metaErrorMessage } from "@/lib/meta/errors";

// sync error stored before metaErrorMessage (raw Meta text, in English): the card shows the message in Portuguese
const RAW_TOKEN = /oauth|access token|session has (expired|been invalidated)/i;
export const cardError = (e: string | null) => (e && RAW_TOKEN.test(e) ? metaErrorMessage(new MetaError(e, 190, "auth", e, undefined, undefined, e)) : e);
