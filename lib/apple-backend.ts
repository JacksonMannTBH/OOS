import { Capacitor, registerPlugin } from '@capacitor/core';
import backend from '../mobile/ios-backend.json';
export const appleBackend = backend;
export const IOS_BUILD = process.env.NEXT_PUBLIC_OOS_PLATFORM === 'ios';
const native = registerPlugin<{
  token(options:{refresh:boolean}):Promise<{token:string}>;
  installation():Promise<{id:string;token:string}>;
}>('OOSBackend');
export const usesAppleBackend = () => IOS_BUILD || Capacitor.getPlatform() === 'ios';
export const appCheckToken = async (refresh=false) => (await native.token({refresh})).token;
export const appleInstallation = () => native.installation();
