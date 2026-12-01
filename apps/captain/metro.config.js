const {getDefaultConfig}=require("expo/metro-config");
const path=require("node:path");
const config=getDefaultConfig(__dirname);
config.watchFolders=[...(config.watchFolders||[]),path.resolve(__dirname,"../..")];
// The peer review harness (fixture accounts, loopback only) exists only in the review build. Every other bundle,
// production included, resolves it to an empty module, so its code and fixture credentials are never shipped.
const reviewBuild=process.env.EXPO_PUBLIC_PEER_REVIEW==="1";
const upstream=config.resolver.resolveRequest;
config.resolver.resolveRequest=(context,moduleName,platform)=>{
  if(!reviewBuild&&/(^|\/)src\/review\/PeerReview$/.test(moduleName))return {type:"empty"};
  return upstream?upstream(context,moduleName,platform):context.resolveRequest(context,moduleName,platform);
};
module.exports=config;
