const {getDefaultConfig}=require("expo/metro-config");
const path=require("node:path");
const config=getDefaultConfig(__dirname);
config.watchFolders=[...(config.watchFolders||[]),path.resolve(__dirname,"../..")];
// The shared NatureCare design kit (packages/naturecare-ui) is imported as "@naturecare/ui". Its own imports
// (react, react-native, react-native-svg, expo-linear-gradient) resolve from this app, so there is one React.
config.resolver.extraNodeModules={...(config.resolver.extraNodeModules||{}),"@naturecare/ui":path.resolve(__dirname,"../../packages/naturecare-ui")};
config.resolver.nodeModulesPaths=[...(config.resolver.nodeModulesPaths||[]),path.resolve(__dirname,"node_modules")];
// The peer review harness (fixture accounts, loopback only) exists only in the review build. Every other bundle,
// production included, resolves it to an empty module, so its code and fixture credentials are never shipped.
const reviewBuild=process.env.EXPO_PUBLIC_PEER_REVIEW==="1";
const galleryBuild=process.env.EXPO_PUBLIC_KIT_GALLERY==="1";
const upstream=config.resolver.resolveRequest;
config.resolver.resolveRequest=(context,moduleName,platform)=>{
  if(!reviewBuild&&/(^|\/)src\/review\/PeerReview$/.test(moduleName))return {type:"empty"};
  if(!galleryBuild&&/(^|\/)src\/review\/KitGallery$/.test(moduleName))return {type:"empty"};
  return upstream?upstream(context,moduleName,platform):context.resolveRequest(context,moduleName,platform);
};
module.exports=config;
