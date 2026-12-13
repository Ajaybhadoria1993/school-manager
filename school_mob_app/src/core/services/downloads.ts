/**
 * Saves the file of a link into the phone's Downloads with Android's own downloader (its notification says when it is there). Where that is not to
 * be had (Android 9 and older, or a build without it), the browser downloads it.
 */
import { Linking, NativeModules } from 'react-native';

interface Downloader {
  save: (url: string, fileName: string) => Promise<string>;
}

/** Gives true when the phone's downloader took it, false when the browser was opened. */
export async function saveFromLink(
  url: string,
  fileName: string,
): Promise<boolean> {
  // `download=1`: the server gives the file to be kept, not shown.
  const address = `${url}?download=1`;
  const phone = NativeModules.Downloads as Downloader | undefined;
  if (phone) {
    try {
      await phone.save(address, fileName);
      return true;
    } catch {
      // The browser can still do it.
    }
  }
  await Linking.openURL(address);
  return false;
}
