const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');

module.exports = {
  entry: './src/index.jsx',
  output: {
    path: path.resolve(__dirname, 'dist/assets'),
    filename: 'main.js',
    clean: true,
  },
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env', '@babel/preset-react'],
          },
        },
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader'],
      },
    ],
  },
  // License notices stay inside main.js: the Zendesk Marketplace refuses a main.js.LICENSE.txt asset.
  optimization: {
    minimizer: [new TerserPlugin({ extractComments: false, terserOptions: { compress: { passes: 2 } } })],
  },
  resolve: {
    extensions: ['.js', '.jsx'],
    // One React copy: Garden's peer install puts React 17 at the repo root, two copies break hooks (React error 321).
    alias: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: './assets/iframe.html',
      filename: '../assets/iframe.html',
    }),
  ],
  devServer: {
    port: 4567,
    static: './dist',
  },
};
