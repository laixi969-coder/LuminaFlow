/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  output: process.env.LUMINAFLOW_RELEASE_BUILD === "1" ? "standalone" : undefined,
  images: {
    unoptimized: true,
  },
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      // PptxGenJS declares browser shims for fs and https. Its ESM build uses Node URLs.
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:(fs|https)$/, resource => {
        if (resource.context.includes("pptxgenjs")) resource.request = resource.request.slice(5);
      }));
    }
    return config;
  },
};

export default nextConfig;
