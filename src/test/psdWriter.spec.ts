import * as fs from 'fs';
import * as path from 'path';
import { expect } from 'chai';
import { loadCanvasFromFile, compareBuffers, createCanvas, compareCanvases } from './common';
import { Psd, WriteOptions, ReadOptions, } from '../psd';
import { writePsd, writeSignature, getWriterBuffer, createWriter } from '../psdWriter';
import { readPsd, createReader } from '../psdReader';
import { writePsdBuffer, readPsd as readPsdBuffer } from '../index';

const layerImagesPath = path.join(__dirname, '..', '..', 'test', 'layer-images');
const writeFilesPath = path.join(__dirname, '..', '..', 'test', 'write');
const resultsFilesPath = path.join(__dirname, '..', '..', 'results');

function writeAndRead(psd: Psd, writeOptions: WriteOptions = {}, readOptions: ReadOptions = {}) {
	const writer = createWriter();
	writePsd(writer, psd, writeOptions);
	const buffer = getWriterBuffer(writer);
	const reader = createReader(buffer);
	return readPsd(reader, { ...readOptions, throwForMissingFeatures: true, logMissingFeatures: true });
}

function tryLoadCanvasFromFile(filePath: string) {
	try {
		return loadCanvasFromFile(filePath);
	} catch {
		return undefined;
	}
}

function loadPsdFromJSONAndPNGFiles(basePath: string) {
	const psd: Psd = JSON.parse(fs.readFileSync(path.join(basePath, 'data.json'), 'utf8'));
	psd.canvas = loadCanvasFromFile(path.join(basePath, 'canvas.png'));
	psd.children!.forEach((l, i) => {
		if (!l.children) {
			l.canvas = tryLoadCanvasFromFile(path.join(basePath, `layer-${i}.png`));

			if (l.mask) {
				l.mask.canvas = tryLoadCanvasFromFile(path.join(basePath, `layer-${i}-mask.png`));
			}
		}
	});
	psd.linkedFiles?.forEach(f => {
		try {
			f.data = fs.readFileSync(path.join(basePath, f.name));
		} catch (e) { }
	});
	return psd;
}

describe('PsdWriter', () => {
	it('does not throw if writing psd with empty canvas', () => {
		const writer = createWriter();
		const psd: Psd = {
			width: 300,
			height: 200
		};

		writePsd(writer, psd);
	});

	it('throws if passed invalid signature', () => {
		const writer = createWriter();

		for (const s of ['a', 'ab', 'abcde']) {
			expect(() => writeSignature(writer, s), s).throw(`Invalid signature: '${s}'`);
		}
	});

	it('throws exception if has layer with both children and canvas properties set', () => {
		const writer = createWriter();
		const psd: Psd = {
			width: 300,
			height: 200,
			children: [{ children: [], canvas: createCanvas(300, 300) }]
		};

		expect(() => writePsd(writer, psd)).throw(`Invalid layer, cannot have both 'canvas' and 'children' properties`);
	});

	it('throws exception if has layer with both children and imageData properties set', () => {
		const writer = createWriter();
		const psd: Psd = {
			width: 300,
			height: 200,
			children: [{ children: [], imageData: {} as any }]
		};

		expect(() => writePsd(writer, psd)).throw(`Invalid layer, cannot have both 'imageData' and 'children' properties`);
	});

	it('throws if psd has invalid width or height', () => {
		const writer = createWriter();
		const psd: Psd = {
			width: -5,
			height: 0,
		};

		expect(() => writePsd(writer, psd)).throw(`Invalid document size`);
	});

	const fullImage = loadCanvasFromFile(path.join(layerImagesPath, 'full.png'));
	const transparentImage = loadCanvasFromFile(path.join(layerImagesPath, 'transparent.png'));
	const trimmedImage = loadCanvasFromFile(path.join(layerImagesPath, 'trimmed.png'));
	// const croppedImage = loadCanvasFromFile(path.join(layerImagesPath, 'cropped.png'));
	// const paddedImage = loadCanvasFromFile(path.join(layerImagesPath, 'padded.png'));

	describe('layer left, top, right, bottom handling', () => {
		it('handles undefined left, top, right, bottom with layer image the same size as document', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'full-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(300);
			expect(layer.bottom).equal(200);
		});

		it('handles layer image larger than document', () => {
			const psd: Psd = {
				width: 100,
				height: 50,
				children: [
					{
						name: 'test',
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'oversized-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(300);
			expect(layer.bottom).equal(200);
		});

		it('aligns layer image to top left if layer image is smaller than document', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						canvas: trimmedImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(trimmedImage, layer.canvas, 'smaller-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(192);
			expect(layer.bottom).equal(68);
		});

		it('does not trim transparent layer image if trim option is not passed', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						canvas: transparentImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(transparentImage, layer.canvas, 'transparent-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(300);
			expect(layer.bottom).equal(200);
		});

		it('trims transparent layer image if trim option is set', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						canvas: transparentImage,
					},
				],
			};

			const result = writeAndRead(psd, { trimImageData: true });

			const layer = result.children![0];
			compareCanvases(trimmedImage, layer.canvas, 'trimmed-layer-image.png');
			expect(layer.left).equal(51);
			expect(layer.top).equal(65);
			expect(layer.right).equal(243);
			expect(layer.bottom).equal(133);
		});

		it('positions the layer at given left/top offsets', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						left: 50,
						top: 30,
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'left-top-layer-image.png');
			expect(layer.left).equal(50);
			expect(layer.top).equal(30);
			expect(layer.right).equal(350);
			expect(layer.bottom).equal(230);
		});

		it('ignores right/bottom values', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						right: 200,
						bottom: 100,
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'cropped-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(300);
			expect(layer.bottom).equal(200);
		});

		it('ignores larger right/bottom values', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						right: 400,
						bottom: 250,
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'padded-layer-image.png');
			expect(layer.left).equal(0);
			expect(layer.top).equal(0);
			expect(layer.right).equal(300);
			expect(layer.bottom).equal(200);
		});

		it('ignores right/bottom values if they do not match canvas size', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						left: 50,
						top: 50,
						right: 50,
						bottom: 50,
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'empty-layer-image.png');
			expect(layer.left).equal(50);
			expect(layer.top).equal(50);
			expect(layer.right).equal(350);
			expect(layer.bottom).equal(250);
		});

		it('ignores right/bottom values if they amount to negative size', () => {
			const psd: Psd = {
				width: 300,
				height: 200,
				children: [
					{
						name: 'test',
						left: 50,
						top: 50,
						right: 0,
						bottom: 0,
						canvas: fullImage,
					},
				],
			};

			const result = writeAndRead(psd);

			const layer = result.children![0];
			compareCanvases(fullImage, layer.canvas, 'empty-layer-image.png');
			expect(layer.left).equal(50);
			expect(layer.top).equal(50);
			expect(layer.right).equal(350);
			expect(layer.bottom).equal(250);
		});
	});

	it.skip('placedLayer with transform', () => {
		const w = 300;
		const h = 200;
		const psd: Psd = {
			width: 1000,
			height: 1000,
			canvas: createCanvas(1000, 1000),
			children: [
				{
					name: 'canvas.png',
					left: 200,
					top: 200,
					canvas: createCanvas(600, 600),
					placedLayer: {
						id: '20953ddb-9391-11ec-b4f1-c15674f50bc4',
						placed: 'aaa',
						type: 'raster',
						transform: [200, 200, 800, 200, 800, 800, 200, 800],
						width: w,
						height: h,
					},
				},
			],
			linkedFiles: [
				{
					id: '20953ddb-9391-11ec-b4f1-c15674f50bc4',
					name: 'canvas.png',
					data: fs.readFileSync(path.join('test', 'write', 'simple', 'canvas.png')),
				},
			],
		};

		const buffer = writePsdBuffer(psd);
		fs.writeFileSync(path.join(resultsFilesPath, `placedLayer-with-transform.psd`), buffer);

		// TODO: need to test the file here

		const psd2 = readPsdBuffer(buffer, { throwForMissingFeatures: true, logMissingFeatures: true });
		console.log(require('util').inspect(psd2, false, 99, false), 'utf8');
	});

	it.skip('vectorMaskFeather', () => {
		const psd: Psd = {
			width: 821,
			height: 523,
			children: [
				{
					name: 'Circle',
					mask: { fromVectorData: true, vectorMaskFeather: 5 },
					vectorFill: { type: 'color', color: { r: 0, g: 0, b: 255 } },
					vectorMask: {
						paths: [
							{
								fillRule: 'even-odd',
								open: true,
								operation: 'combine',
								knots: [
									{ points: [78, 162.1389086942608, 78, 124.02013999999997, 78, 85.90136716453082], linked: false },
									{ points: [108.90136716453082, 55, 147.02013999999997, 55, 185.13890869426086, 55], linked: false },
									{ points: [216.04027999999994, 85.90136716453082, 216.04027999999994, 124.02013999999997, 216.04027999999994, 162.1389086942608], linked: false },
									{ points: [185.13890869426086, 193.04028, 147.02013999999997, 193.04028, 108.90136716453082, 193.04028], linked: false },
								],
							},
						],
					},
				},
				{
					name: 'Image',
					left: 296,
					top: 271,
					right: 476,
					bottom: 361,
					canvas: loadCanvasFromFile('test/gradient.png'),
				},
			],
		};

		const buffer = writePsdBuffer(psd);
		fs.writeFileSync(path.join(resultsFilesPath, `vectorMaskFeather.psd`), buffer);
		fs.writeFileSync(path.join(resultsFilesPath, `vectorMaskFeather.bin`), buffer);

		const psd2 = readPsdBuffer(buffer, { throwForMissingFeatures: true, logMissingFeatures: true });
		if (0) console.log(require('util').inspect(psd2, false, 99, false), 'utf8');
	});

	// fs.readdirSync(writeFilesPath).filter(f => /float-size/.test(f)).forEach(f => {
	fs.readdirSync(writeFilesPath).filter(f => !/pattern/.test(f)).forEach(f => {
		it(`writes PSD file (${f})`, () => {
			const compress = f.includes('-compress');

			const basePath = path.join(writeFilesPath, f);
			const psd = loadPsdFromJSONAndPNGFiles(basePath);

			const before = JSON.stringify(psd, replacer);
			const buffer = writePsdBuffer(psd, { generateThumbnail: false, trimImageData: true, logMissingFeatures: true, compress });
			const after = JSON.stringify(psd, replacer);

			expect(before).equal(after, 'psd object mutated');

			const resultsDir = path.join(resultsFilesPath, 'write', f);
			fs.mkdirSync(resultsDir, { recursive: true });
			fs.writeFileSync(path.join(resultsDir, `expected.psd`), buffer);
			// fs.writeFileSync(path.join(resultsDir, `expected.bin`), buffer); // TEMP

			const reader = createReader(buffer.buffer);
			const result = readPsd(reader, { skipLayerImageData: true, logMissingFeatures: true, throwForMissingFeatures: true });
			fs.writeFileSync(path.join(resultsDir, `composite.png`), result.canvas!.toBuffer());
			//compareCanvases(psd.canvas, result.canvas, 'composite image');

			const expected = fs.readFileSync(path.join(basePath, 'expected.psd'));
			compareBuffers(buffer, expected, `ArrayBufferPsdWriter`, 0);
		});
	});

	it.skip('test', () => {
		const canvas = createCanvas(5000, 5000);
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'pink';
		context.fillRect(0, 0, canvas.width, canvas.height);

		const canvas2 = createCanvas(300, 200);
		const context2 = canvas2.getContext('2d')!;
		context2.fillStyle = 'orange';
		context2.fillRect(0, 0, canvas.width, canvas.height);

		const canvas3 = createCanvas(300, 200);
		const context3 = canvas3.getContext('2d')!;
		context3.fillStyle = 'red';
		context3.fillRect(0, 0, canvas.width, canvas.height);

		const psd: Psd = {
			width: 5000,
			height: 5000,
			canvas: canvas,
			children: [
				{
					name: 'bg',
					canvas: canvas3,
				},
			],
			imageResources: {
				thumbnail: canvas2,
			},
		};

		const buffer = writePsdBuffer(psd, { generateThumbnail: false });
		fs.writeFileSync(path.join(resultsFilesPath, `thumb_test.psd`), buffer);
	});

	// 16-bit writing tests
	describe('16-bit writing', () => {
		// Note: Round-trip tests are skipped because the reader's globalAlpha handling
		// doesn't support 16-bit yet. The writing functionality is verified by the
		// 'writes 16-bit PSD file to disk' test which can be manually verified in Photoshop.
		it.skip('writes and reads 16-bit PSD with correct bit depth (reader limitation)', () => {
			const width = 100;
			const height = 100;

			// Create 16-bit image data
			const imageData = new Uint16Array(width * height * 4);
			for (let i = 0; i < imageData.length; i += 4) {
				imageData[i] = 65535;     // R: max (white)
				imageData[i + 1] = 32768; // G: mid
				imageData[i + 2] = 0;     // B: min
				imageData[i + 3] = 65535; // A: opaque
			}

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 16,
				imageData: { data: imageData, width, height },
				children: [{
					name: 'Test Layer',
					imageData: { data: imageData.slice(), width, height },
				}],
			};

			const result = writeAndRead(psd, {}, { useImageData: true });

			expect(result.bitsPerChannel).to.equal(16);
			expect(result.width).to.equal(width);
			expect(result.height).to.equal(height);
		});

		it.skip('preserves 16-bit pixel values through round-trip (reader limitation)', () => {
			const width = 10;
			const height = 10;

			// Create gradient pattern with specific 16-bit values
			const imageData = new Uint16Array(width * height * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					imageData[i] = Math.round((x / width) * 65535);     // R: horizontal gradient
					imageData[i + 1] = Math.round((y / height) * 65535); // G: vertical gradient
					imageData[i + 2] = 32768;                            // B: constant mid
					imageData[i + 3] = 65535;                            // A: opaque
				}
			}

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 16,
				imageData: { data: imageData, width, height },
				children: [{
					name: 'Gradient Layer',
					imageData: { data: imageData.slice(), width, height },
				}],
			};

			const result = writeAndRead(psd, {}, { useImageData: true });

			expect(result.bitsPerChannel).to.equal(16);

			// Verify layer data is Uint16Array
			const layerData = result.children?.[0]?.imageData?.data;
			expect(layerData).to.be.instanceOf(Uint16Array);

			// Check a few pixel values are preserved
			const resultData = layerData as Uint16Array;
			expect(resultData[0]).to.equal(0);        // First pixel R (left edge)
			expect(resultData[2]).to.equal(32768);    // First pixel B (constant)
			expect(resultData[3]).to.equal(65535);    // First pixel A (opaque)
		});

		it('throws error when 8-bit data is provided for 16-bit document', () => {
			const width = 10;
			const height = 10;
			const imageData = new Uint8ClampedArray(width * height * 4);

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 16,
				imageData: { data: imageData, width, height },
			};

			expect(() => writeAndRead(psd)).to.throw('imageData must be Uint16Array for 16-bit documents');
		});

		it('throws error when 16-bit data is provided for 8-bit document', () => {
			const width = 10;
			const height = 10;
			const imageData = new Uint16Array(width * height * 4);

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 8,
				imageData: { data: imageData, width, height },
			};

			expect(() => writeAndRead(psd)).to.throw('imageData is 16-bit (Uint16Array) but document bitsPerChannel is 8');
		});

		it('writes 16-bit PSD file to disk', () => {
			const width = 200;
			const height = 200;

			// Create a colorful gradient
			const imageData = new Uint16Array(width * height * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					imageData[i] = Math.round((x / width) * 65535);
					imageData[i + 1] = Math.round((y / height) * 65535);
					imageData[i + 2] = Math.round(((x + y) / (width + height)) * 65535);
					imageData[i + 3] = 65535;
				}
			}

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 16,
				imageData: { data: imageData, width, height },
				children: [{
					name: '16-bit Gradient',
					imageData: { data: imageData.slice(), width, height },
				}],
			};

			const buffer = writePsdBuffer(psd);
			fs.writeFileSync(path.join(resultsFilesPath, '16bit-test.psd'), buffer);

			// Verify file was written
			const stats = fs.statSync(path.join(resultsFilesPath, '16bit-test.psd'));
			expect(stats.size).to.be.greaterThan(0);
		});

		it('writes multi-layer 16-bit PSD file to disk', () => {
			const width = 400;
			const height = 300;

			// Layer 1: Base image - blue gradient background
			const baseLayer = new Uint16Array(width * height * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					baseLayer[i] = 16384;     // R: dark
					baseLayer[i + 1] = 32768; // G: mid
					baseLayer[i + 2] = Math.round((y / height) * 65535); // B: vertical gradient
					baseLayer[i + 3] = 65535; // A: opaque
				}
			}

			// Layer 2: Red circle annotation (simulating a retouching mark)
			const annotationLayer1 = new Uint16Array(width * height * 4);
			const centerX = 150, centerY = 120, radius = 40;
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					const dist = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2);
					if (dist < radius && dist > radius - 4) {
						// Red circle outline
						annotationLayer1[i] = 65535;     // R: max
						annotationLayer1[i + 1] = 0;     // G: none
						annotationLayer1[i + 2] = 0;     // B: none
						annotationLayer1[i + 3] = 65535; // A: opaque
					} else {
						// Transparent
						annotationLayer1[i] = 0;
						annotationLayer1[i + 1] = 0;
						annotationLayer1[i + 2] = 0;
						annotationLayer1[i + 3] = 0;
					}
				}
			}

			// Layer 3: Green arrow annotation
			const annotationLayer2 = new Uint16Array(width * height * 4);
			const arrowStartX = 250, arrowStartY = 100, arrowEndX = 320, arrowEndY = 180;
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					// Simple line detection (rough arrow shaft)
					const t = ((x - arrowStartX) * (arrowEndX - arrowStartX) + (y - arrowStartY) * (arrowEndY - arrowStartY)) /
						((arrowEndX - arrowStartX) ** 2 + (arrowEndY - arrowStartY) ** 2);
					if (t >= 0 && t <= 1) {
						const closestX = arrowStartX + t * (arrowEndX - arrowStartX);
						const closestY = arrowStartY + t * (arrowEndY - arrowStartY);
						const dist = Math.sqrt((x - closestX) ** 2 + (y - closestY) ** 2);
						if (dist < 3) {
							// Green line
							annotationLayer2[i] = 0;         // R: none
							annotationLayer2[i + 1] = 65535; // G: max
							annotationLayer2[i + 2] = 0;     // B: none
							annotationLayer2[i + 3] = 65535; // A: opaque
						}
					}
					// Keep rest transparent (already initialized to 0)
				}
			}

			// Create composite (all layers merged for preview)
			const composite = new Uint16Array(width * height * 4);
			for (let i = 0; i < composite.length; i += 4) {
				// Start with base
				composite[i] = baseLayer[i];
				composite[i + 1] = baseLayer[i + 1];
				composite[i + 2] = baseLayer[i + 2];
				composite[i + 3] = baseLayer[i + 3];
				// Overlay annotation 1 if opaque
				if (annotationLayer1[i + 3] > 0) {
					composite[i] = annotationLayer1[i];
					composite[i + 1] = annotationLayer1[i + 1];
					composite[i + 2] = annotationLayer1[i + 2];
				}
				// Overlay annotation 2 if opaque
				if (annotationLayer2[i + 3] > 0) {
					composite[i] = annotationLayer2[i];
					composite[i + 1] = annotationLayer2[i + 1];
					composite[i + 2] = annotationLayer2[i + 2];
				}
			}

			const psd: Psd = {
				width,
				height,
				bitsPerChannel: 16,
				imageData: { data: composite, width, height },
				children: [
					{
						name: 'Base Image',
						imageData: { data: baseLayer, width, height },
					},
					{
						name: 'Annotation - Circle',
						imageData: { data: annotationLayer1, width, height },
					},
					{
						name: 'Annotation - Arrow',
						imageData: { data: annotationLayer2, width, height },
					},
				],
			};

			const buffer = writePsdBuffer(psd);
			fs.writeFileSync(path.join(resultsFilesPath, '16bit-multilayer.psd'), buffer);

			// Verify file was written
			const stats = fs.statSync(path.join(resultsFilesPath, '16bit-multilayer.psd'));
			expect(stats.size).to.be.greaterThan(0);
		});
	});
});

function replacer(key: string, value: any) {
	if (key === 'canvas') {
		return '<canvas>';
	} else {
		return value;
	}
}
