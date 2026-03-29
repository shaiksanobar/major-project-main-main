// ⚡ LOAD TENSORFLOW C++ BACKEND FIRST FOR MASSIVE SPEEDUP (50-100x faster)
try {
  require('@tensorflow/tfjs-node');
  console.log('⚡ TensorFlow.js Node backend loaded - 50-100x speedup enabled!');
} catch (err) {
  console.warn('⚠️  TensorFlow.js Node backend not available, falling back to slower JS backend');
  console.warn('   To enable: npm install @tensorflow/tfjs-node');
}

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { ethers } = require('ethers');
const Tesseract = require('tesseract.js');
const sharp = require('sharp');
const canvas = require('canvas');
const { Canvas, Image, ImageData, createCanvas, loadImage } = canvas;
const faceapi = require('face-api.js');

// Monkey patch for Node.js environment (required for face-api.js Node compatibility)
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });

const app = express();
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({ dest: UPLOAD_DIR });

// ==================== CONFIGURATION ====================
const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const RPC_URL = 'http://127.0.0.1:8545'; // Hardhat local node
const PRIVATE_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'; // Hardhat node admin account (0xf39...)

const CONTRACT_ABI = [
  'function adminRegisterIdentity(address user, string memory _hash)',
  'function verifyIdentity(address user)',
  'function getStatus(address user) view returns (bool)'
];

// ==================== STATE ====================
let faceapi_loaded = false;
let provider, signer, contract;

// ==================== ERROR HANDLING ====================

// Global error handler for uncaught rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection:', reason);
});

async function initializeFaceAPI() {
  if (faceapi_loaded) return;

  console.log('Loading face-api models...');
  
  // Load models from backend models directory
  const MODEL_URL = path.resolve(__dirname, 'models');
  
  try {
    await faceapi.nets.tinyFaceDetector.loadFromDisk(path.join(MODEL_URL, 'tiny_face_detector'));
    await faceapi.nets.faceLandmark68Net.loadFromDisk(path.join(MODEL_URL, 'face_landmark_68'));
    await faceapi.nets.faceRecognitionNet.loadFromDisk(path.join(MODEL_URL, 'face_recognition_model'));

    // Load SSD Mobilenet fallback model if available in the repo
    try {
      await faceapi.nets.ssdMobilenetv1.loadFromDisk(path.join(MODEL_URL, 'ssd_mobilenetv1'));
      console.log('✅ SSD Mobilenet v1 fallback model loaded');
    } catch (ssdErr) {
      console.warn('⚠️  SSD Mobilenet v1 model not found. TinyFaceDetector fallback only.');
      console.warn('   To add SSD fallback, download ssd_mobilenetv1_* model files to models/ssd_mobilenetv1');
    }

    console.log('✅ Face-API models loaded');
    faceapi_loaded = true;
  } catch (err) {
    console.error('❌ Failed to load face-api models:', err.message);
    throw err;
  }
}

async function initializeBlockchain() {
  try {
    provider = new ethers.JsonRpcProvider(RPC_URL);
    signer = new ethers.Wallet(PRIVATE_KEY, provider);
    contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
    console.log('✅ Blockchain initialized - Connected to contract at', CONTRACT_ADDRESS);
  } catch (err) {
    console.error('❌ Failed to initialize blockchain:', err.message);
    throw err;
  }
}

// ==================== HELPER FUNCTIONS ====================

/**
 * Load image and return canvas for face-api.js
 * Works with Node.js using canvas library
 */
async function preprocessImage(filePath) {
  try {
    console.log(`🖼️  Preprocessing image: ${filePath}`);

    // Load image with Sharp
    let image = sharp(filePath);

    // Get image metadata
    const metadata = await image.metadata();
    console.log(`   Original size: ${metadata.width}x${metadata.height}, format: ${metadata.format}`);

    // Resize if too small (minimum 200x200 for better detection)
    if (metadata.width < 200 || metadata.height < 200) {
      const scale = Math.max(200 / metadata.width, 200 / metadata.height);
      const newWidth = Math.round(metadata.width * scale);
      const newHeight = Math.round(metadata.height * scale);

      image = image.resize(newWidth, newHeight, {
        withoutEnlargement: false,
        kernel: sharp.kernel.lanczos3
      });

      console.log(`   Resized to: ${newWidth}x${newHeight}`);
    }

    // Enhance contrast and brightness
    image = image
      .modulate({
        brightness: 1.1,  // Slight brightness increase
        saturation: 1.2   // Slight saturation increase
      })
      .sharpen({
        sigma: 1.0,
        m1: 1.0,
        m2: 2.0
      });

    // Convert to JPEG with high quality for better face detection
    const processedBuffer = await image
      .jpeg({ quality: 95 })
      .toBuffer();

    console.log(`   Preprocessing complete, new size: ${processedBuffer.length} bytes`);

    return processedBuffer;
  } catch (err) {
    console.error(`❌ Image preprocessing error:`, err.message);
    // Return original file if preprocessing fails
    return fs.readFileSync(filePath);
  }
}

async function loadImageAsCanvas(filePath) {
  console.log(`📸 Loading image from: ${filePath}`);
  
  try {
    // Preprocess image for better face detection
    const processedBuffer = await preprocessImage(filePath);
    
    // Load image using canvas library (which face-api can recognize)
    let image = await loadImage(processedBuffer);
    console.log(`✓ Image loaded: ${image.width}x${image.height}`);
    
    // Resize if too large to prevent memory issues
    if (image.width > 800 || image.height > 800) {
      console.log(`Resizing image from ${image.width}x${image.height}`);
      
      // Use sharp to resize and convert to PNG buffer
      const resizedBuffer = await sharp(processedBuffer)
        .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
      
      // Load resized image
      image = await loadImage(resizedBuffer);
      console.log(`✓ Resized to: ${image.width}x${image.height}`);
    }
    
    // Create canvas and draw image on it
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    
    console.log(`✓ Canvas created: ${canvas.width}x${canvas.height}`);
    return canvas;
  } catch (err) {
    console.error(`❌ Failed to load image: ${err.message}`);
    throw new Error(`Image loading failed: ${err.message}`);
  }
}

const FACE_DETECTOR_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 512,  // Increased from 320 for better detection
  scoreThreshold: 0.3  // Increased from 0.1 for better quality
});

// Alternative detection options for fallback
const FACE_DETECTOR_OPTIONS_LENIENT = new faceapi.TinyFaceDetectorOptions({
  inputSize: 512,
  scoreThreshold: 0.1  // Very lenient for fallback
});

// Even more lenient for desperate fallback
const FACE_DETECTOR_OPTIONS_DESPERATE = new faceapi.TinyFaceDetectorOptions({
  inputSize: 512,
  scoreThreshold: 0.01  // Extremely lenient
});

function assertCanvas(inCanvas, context = 'face detection') {
  if (!inCanvas || typeof inCanvas.getContext !== 'function') {
    throw new Error(`Invalid canvas object provided to ${context}`);
  }
  if (inCanvas.width <= 0 || inCanvas.height <= 0) {
    throw new Error(`Canvas has invalid dimensions (${inCanvas.width}x${inCanvas.height})`);
  }
}

function rotateCanvas(sourceCanvas, degrees) {
  const rad = (degrees * Math.PI) / 180;
  const swapped = degrees === 90 || degrees === 270;
  const width = swapped ? sourceCanvas.height : sourceCanvas.width;
  const height = swapped ? sourceCanvas.width : sourceCanvas.height;
  const rotatedCanvas = createCanvas(width, height);
  const ctx = rotatedCanvas.getContext('2d');

  ctx.translate(width / 2, height / 2);
  ctx.rotate(rad);
  ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);

  return rotatedCanvas;
}

function normalizeDescriptor(rawDescriptor) {
  if (!rawDescriptor) {
    throw new Error('Face descriptor is missing');
  }

  if (Array.isArray(rawDescriptor)) {
    return rawDescriptor;
  }

  if (ArrayBuffer.isView(rawDescriptor)) {
    return Array.from(rawDescriptor);
  }

  if (typeof rawDescriptor.dataSync === 'function') {
    return Array.from(rawDescriptor.dataSync());
  }

  if (typeof rawDescriptor.data === 'function') {
    throw new Error('Async tensor descriptors are not supported in this pipeline');
  }

  if (ArrayBuffer.isView(rawDescriptor.data)) {
    return Array.from(rawDescriptor.data);
  }

  throw new Error('Unsupported face descriptor format');
}

async function detectFacesOnCanvas(canvas, options) {
  return await faceapi
    .detectAllFaces(canvas, options)
    .withFaceLandmarks()
    .withFaceDescriptors();
}

async function detectFaceDescriptor(filePath, label = 'image') {
  const canvas = await loadImageAsCanvas(filePath);
  assertCanvas(canvas, label);

  console.log(`🔍 Starting face detection for ${label}...`);
  console.log(`   Canvas size: ${canvas.width}x${canvas.height}`);

  const history = [];

  const recordHistory = (mode, rotation, options, detections) => {
    history.push({
      mode,
      rotation,
      threshold: options.scoreThreshold || null,
      inputSize: options.inputSize || null,
      facesFound: detections.length,
      maxScore: detections.length > 0 ? Math.max(...detections.map(d => d.detection.score)).toFixed(4) : null
    });
  };

  const tryDetection = async (cvs, options, mode, rotation = 0) => {
    const detections = await faceapi
      .detectAllFaces(cvs, options)
      .withFaceLandmarks()
      .withFaceDescriptors();

    recordHistory(mode, rotation, options, detections);
    return detections;
  };

  try {
    let detections = await tryDetection(canvas, FACE_DETECTOR_OPTIONS, 'standard', 0);

    if (detections.length === 0) {
      detections = await tryDetection(canvas, FACE_DETECTOR_OPTIONS_LENIENT, 'lenient', 0);
    }

    if (detections.length === 0) {
      detections = await tryDetection(canvas, FACE_DETECTOR_OPTIONS_DESPERATE, 'desperate', 0);
    }

    if (detections.length === 0) {
      for (const angle of [90, 180, 270]) {
        console.log(`   Attempt rotation fallback at ${angle}° for ${label}`);
        const rotatedCanvas = rotateCanvas(canvas, angle);

        detections = await tryDetection(rotatedCanvas, FACE_DETECTOR_OPTIONS, 'standard_rotated', angle);
        if (detections.length > 0) break;

        detections = await tryDetection(rotatedCanvas, FACE_DETECTOR_OPTIONS_LENIENT, 'lenient_rotated', angle);
        if (detections.length > 0) break;

        detections = await tryDetection(rotatedCanvas, FACE_DETECTOR_OPTIONS_DESPERATE, 'desperate_rotated', angle);
        if (detections.length > 0) break;
      }
    }

    if (detections.length === 0 && faceapi.nets.ssdMobilenetv1 && faceapi.nets.ssdMobilenetv1.params) {
      console.log('   Attempting SSD Mobilenet fallback for', label);
      const ssdOptions = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 });
      const ssdDetections = await faceapi
        .detectAllFaces(canvas, ssdOptions)
        .withFaceLandmarks()
        .withFaceDescriptors();

      history.push({
        mode: 'ssdMobilenetv1',
        rotation: 0,
        threshold: ssdOptions.minConfidence,
        inputSize: null,
        facesFound: ssdDetections.length,
        maxScore: ssdDetections.length > 0 ? Math.max(...ssdDetections.map(d => d.detection.score)).toFixed(4) : null
      });

      detections = ssdDetections;
    }

    if (detections.length === 0) {
      console.log(`   All detection attempts failed for ${label} - no faces found`);
      return { detected: false, descriptor: null, history };
    }

    const bestDetection = detections.reduce((best, current) =>
      current.detection.score > best.detection.score ? current : best
    );

    const descriptor = normalizeDescriptor(bestDetection.descriptor);
    console.log(`✅ Face detected in ${label} - descriptor length: ${descriptor.length}`);
    console.log(`   Detection score: ${bestDetection.detection.score?.toFixed(4) || 'unknown'}`);
    console.log(`   Face box: ${bestDetection.detection.box.x?.toFixed(1)}, ${bestDetection.detection.box.y?.toFixed(1)}, ${bestDetection.detection.box.width?.toFixed(1)}, ${bestDetection.detection.box.height?.toFixed(1)}`);

    return { detected: true, descriptor, history };
  } catch (err) {
    console.error(`❌ Face detection error for ${label}:`, err.message);
    console.error(`   Error stack:`, err.stack?.substring(0, 200));
    return { detected: false, descriptor: null, history };
  }
}

/**
 * Extract face descriptor from image file
 */
async function getFaceDescriptor(filePath) {
  try {
    console.log(`Loading image for descriptor extraction: ${filePath}`);
    const result = await detectFaceDescriptor(filePath, 'getFaceDescriptor');
    if (!result.detected || !result.descriptor) {
      throw new Error('No face detected in image');
    }
    return result.descriptor;
  } catch (err) {
    console.error(`Face detection failed for ${filePath}:`, err.message);
    throw new Error(`Face detection failed: ${err.message}`);
  }
}

/**
 * Calculate Euclidean distance between two face descriptors
 */
function calculateFaceDistance(descriptor1, descriptor2) {
  if (!descriptor1 || !descriptor2) {
    throw new Error('Face descriptors are required for comparison');
  }

  if (descriptor1.length !== descriptor2.length) {
    throw new Error(`Descriptor length mismatch: ${descriptor1.length} vs ${descriptor2.length}`);
  }

  let sum = 0;
  for (let i = 0; i < descriptor1.length; i++) {
    const diff = descriptor1[i] - descriptor2[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Compare two face descriptors - returns true if same person
 * Distance threshold around 0.6 is a safer default for face-api.js.
 * Lower threshold = stricter matching.
 */
function compareFaces(descriptor1, descriptor2, threshold = 0.68) {
  const distance = calculateFaceDistance(descriptor1, descriptor2);
  console.log(`Face distance: ${distance.toFixed(4)} (threshold: ${threshold})`);

  const match = distance < threshold;
  const nearMatch = distance < 0.78 && distance >= threshold;

  return {
    match,
    nearMatch,
    distance: parseFloat(distance.toFixed(4)),
    threshold
  };
}

/**
 * Extract text from ID document using Tesseract OCR
 */
async function extractIDText(filePath) {
  try {
    console.log('📄 Starting OCR on file:', filePath);
    
    // Use simple recognize method without complex worker config
    // This avoids langsArr.map errors and is more reliable
    const result = await Tesseract.recognize(
      filePath,
      'eng',
      {
        logger: m => {
          if (m.status === 'recognizing text' && m.progress) {
            const progress = Math.round(m.progress * 100);
            if (progress % 20 === 0) {  // Log every 20%
              console.log(`📄 OCR Progress: ${progress}%`);
            }
          }
        }
      }
    );

    const text = result.data.text;
    console.log(`✅ OCR Complete - Extracted ${text.length} characters from ID`);
    
    // Extract common ID fields
    const lines = text.split('\n').filter(line => line.trim());
    
    return {
      raw_text: text,
      processed_lines: lines,
      doc_length: text.length
    };
  } catch (err) {
    console.error('❌ OCR Error:', err.message);
    console.error('⚠️  OCR Stack:', err.stack);
    
    // Return error marker instead of throwing to allow verification to continue
    return {
      raw_text: 'OCR_ERROR: ' + err.message,
      processed_lines: [],
      doc_length: 0,
      error: true,
      errorMessage: err.message
    };
  }
}

/**
 * Generate identity hash from extracted data
 */
function generateIdentityHash(ocrData) {
  const combined = ocrData.raw_text + new Date().toISOString();
  return ethers.keccak256(ethers.toUtf8Bytes(combined));
}

/**
 * Generate a Decentralized Identifier (DID) for the user
 * Format: did:identity:{userAddress}:{identityHashShort}
 */
function generateDID(userAddress, identityHash) {
  // Use first 16 chars of identity hash for DID
  const hashShort = identityHash.slice(2, 18);
  const did = `did:identity:${userAddress.slice(2, 10).toLowerCase()}${hashShort}`;
  return did;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function getDateVariants(dateValue) {
  if (!dateValue) return [];

  const raw = String(dateValue).trim();
  const digits = digitsOnly(raw);
  const variants = new Set([raw, digits]);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (match) {
    const [, year, month, day] = match;
    variants.add(`${day}/${month}/${year}`);
    variants.add(`${day}-${month}-${year}`);
    variants.add(`${month}/${day}/${year}`);
    variants.add(`${month}-${day}-${year}`);
    variants.add(`${day}${month}${year}`);
    variants.add(`${month}${day}${year}`);
    variants.add(`${year}${month}${day}`);
  }

  return Array.from(variants).filter(Boolean);
}

function findBestTokenCoverage(tokens, ocrText) {
  if (!tokens.length) return 0;
  const hits = tokens.filter(token => ocrText.includes(token)).length;
  return hits / tokens.length;
}

function pickBestCandidate(candidates) {
  return candidates
    .filter(candidate => candidate && candidate.value)
    .sort((a, b) => (b.score || 0) - (a.score || 0))[0] || null;
}

function extractLikelyDocumentFields(ocrData, documentType) {
  const rawText = String(ocrData?.raw_text || '');
  const lines = String(ocrData?.processed_lines?.join('\n') || rawText)
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  const normalizedDocType = normalizeText(documentType);
  const upperText = rawText.toUpperCase();
  const candidates = {
    governmentId: [],
    dateOfBirth: [],
    fullName: []
  };

  const pushCandidate = (field, value, score) => {
    if (!value) return;
    candidates[field].push({ value: String(value).trim(), score });
  };

  const aadhaarMatches = rawText.match(/\b\d{4}\s?\d{4}\s?\d{4}\b/g) || [];
  aadhaarMatches.forEach(value => pushCandidate('governmentId', value.replace(/\s+/g, ''), 95));

  const panMatches = upperText.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g) || [];
  panMatches.forEach(value => pushCandidate('governmentId', value, 95));

  const passportMatches = upperText.match(/\b[A-PR-WY][1-9]\d{6}\b/g) || [];
  passportMatches.forEach(value => pushCandidate('governmentId', value, 92));

  const genericIdMatches = upperText.match(/\b[A-Z0-9]{8,18}\b/g) || [];
  genericIdMatches.forEach(value => {
    if (!/^(INDIA|REPUBLIC|GOVERNMENT|MALE|FEMALE|DOB|NAME)$/.test(value)) {
      pushCandidate('governmentId', value, 55);
    }
  });

  const dateMatches = rawText.match(/\b\d{2}[\/\-]\d{2}[\/\-]\d{4}\b|\b\d{4}[\/\-]\d{2}[\/\-]\d{2}\b/g) || [];
  dateMatches.forEach(value => pushCandidate('dateOfBirth', value, 85));

  lines.forEach((line, index) => {
    const upperLine = line.toUpperCase();
    const nextLine = lines[index + 1] || '';

    if (/DOB|DATE OF BIRTH|BIRTH/i.test(line)) {
      const match = line.match(/\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2}/);
      if (match) pushCandidate('dateOfBirth', match[0], 98);
      else if (nextLine) pushCandidate('dateOfBirth', nextLine, 70);
    }

    if (/NAME/i.test(line)) {
      const afterLabel = line.split(/name/i)[1]?.replace(/[:\-]/g, ' ').trim();
      if (afterLabel) pushCandidate('fullName', afterLabel, 90);
      else if (nextLine) pushCandidate('fullName', nextLine, 72);
    }

    if (/AADHAAR|Aadhaar/i.test(normalizedDocType) || /GOVERNMENT OF INDIA|UNIQUE IDENTIFICATION/i.test(upperText)) {
      if (/^\d{4}\s\d{4}\s\d{4}$/.test(line)) {
        pushCandidate('governmentId', line.replace(/\s+/g, ''), 99);
      }
    }

    if (/PAN/i.test(normalizedDocType) || /INCOME TAX|PERMANENT ACCOUNT NUMBER/i.test(upperText)) {
      const match = upperLine.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
      if (match) pushCandidate('governmentId', match[0], 99);
    }

    if (/PASSPORT/i.test(normalizedDocType) || /PASSPORT/i.test(upperText)) {
      const match = upperLine.match(/\b[A-PR-WY][1-9]\d{6}\b/);
      if (match) pushCandidate('governmentId', match[0], 99);
    }

    if (/^[A-Z][A-Z\s]{4,}$/.test(upperLine) && !/(GOVERNMENT|INDIA|REPUBLIC|DOB|BIRTH|MALE|FEMALE|ADDRESS|PASSPORT|INCOME TAX)/.test(upperLine)) {
      pushCandidate('fullName', line, 60);
    }
  });

  return {
    governmentId: pickBestCandidate(candidates.governmentId),
    dateOfBirth: pickBestCandidate(candidates.dateOfBirth),
    fullName: pickBestCandidate(candidates.fullName),
    candidates
  };
}

function matchEnteredIdentity(ocrData, enteredData) {
  const rawText = String(ocrData?.raw_text || '');
  const normalizedOcrText = normalizeText(rawText);
  const compactOcrDigits = digitsOnly(rawText);
  const extractedFields = extractLikelyDocumentFields(ocrData, enteredData?.documentType);

  const normalizedName = normalizeText(enteredData?.fullName);
  const nameTokens = normalizedName.split(' ').filter(token => token.length >= 2);
  const nameCoverage = findBestTokenCoverage(nameTokens, normalizedOcrText);
  const extractedName = normalizeText(extractedFields.fullName?.value);
  const extractedNameCoverage = extractedName
    ? findBestTokenCoverage(nameTokens, extractedName)
    : 0;
  const bestNameCoverage = Math.max(nameCoverage, extractedNameCoverage);

  const dobVariants = getDateVariants(enteredData?.dateOfBirth);
  const dobMatched = dobVariants.some(variant => {
    const normalizedVariant = normalizeText(variant);
    const digitVariant = digitsOnly(variant);
    return (
      (normalizedVariant && normalizedOcrText.includes(normalizedVariant)) ||
      (digitVariant && compactOcrDigits.includes(digitVariant)) ||
      (extractedFields.dateOfBirth?.value && digitsOnly(extractedFields.dateOfBirth.value).includes(digitVariant))
    );
  });

  const governmentIdRaw = String(enteredData?.governmentId || '').trim().toUpperCase();
  const governmentIdDigits = digitsOnly(governmentIdRaw);
  const extractedGovernmentId = String(extractedFields.governmentId?.value || '').trim().toUpperCase();
  const governmentIdMatched =
    (governmentIdDigits.length >= 4 && (
      compactOcrDigits.includes(governmentIdDigits) ||
      digitsOnly(extractedGovernmentId).includes(governmentIdDigits)
    )) ||
    (!!governmentIdRaw && extractedGovernmentId === governmentIdRaw);

  const matchedFields = [];
  const missingFields = [];
  const mismatchReasons = [];

  if (bestNameCoverage >= 0.6) matchedFields.push('fullName');
  else if (enteredData?.fullName) {
    missingFields.push('fullName');
    mismatchReasons.push('Full name entered by the user was not confidently found on the ID');
  }

  if (dobMatched) matchedFields.push('dateOfBirth');
  else if (enteredData?.dateOfBirth) {
    missingFields.push('dateOfBirth');
    mismatchReasons.push('Date of birth did not match the OCR text extracted from the ID');
  }

  if (governmentIdMatched) matchedFields.push('governmentId');
  else if (enteredData?.governmentId) {
    missingFields.push('governmentId');
    mismatchReasons.push('Government ID number did not match the OCR text extracted from the ID');
  }

  const confidenceScore = Math.round(
    (Math.min(bestNameCoverage, 1) * 40) + (dobMatched ? 30 : 0) + (governmentIdMatched ? 30 : 0)
  );

  return {
    entered: {
      fullName: enteredData?.fullName || '',
      dateOfBirth: enteredData?.dateOfBirth || '',
      governmentId: enteredData?.governmentId || '',
      documentType: enteredData?.documentType || ''
    },
    matched: matchedFields.length === 3,
    matchedFields,
    missingFields,
    mismatchReasons,
    confidenceScore,
    extracted: {
      fullName: extractedFields.fullName?.value || '',
      dateOfBirth: extractedFields.dateOfBirth?.value || '',
      governmentId: extractedFields.governmentId?.value || ''
    },
    details: {
      fullName: {
        matched: bestNameCoverage >= 0.6,
        tokenCoverage: Number(bestNameCoverage.toFixed(2))
      },
      dateOfBirth: {
        matched: dobMatched,
        checkedVariants: dobVariants.slice(0, 8)
      },
      governmentId: {
        matched: governmentIdMatched,
        digitsLength: governmentIdDigits.length
      }
    }
  };
}

function getBiometricConfidence(faceDistance, facesMatch) {
  if (!Number.isFinite(faceDistance)) {
    return 0;
  }

  const score = Math.max(0, Math.min(100, Math.round((1 - faceDistance / 0.68) * 100)));
  return facesMatch ? score : Math.min(score, 35);
}

/**
 * Calculate trust/confidence score (0-100) based on verification results
 * Scoring:
 * - Base: 30 points
 * - Face match: +40 points (CRITICAL for trust)
 * - No OCR errors: +15 points
 * - Blockchain registered: +10 points
 * - Blockchain verified: +5 points
 * - Face match is mandatory for "Highly Trusted" status
 */
function calculateTrustScore(verificationResults) {
  const biometricScore = verificationResults.facePhase.biometric_confidence ?? 0;
  const identityScore = verificationResults.ocrPhase.identity_match?.confidenceScore ?? 0;
  const ocrQualityScore = Math.min(
    100,
    Math.round(((verificationResults.ocrPhase.extracted_text_length || 0) / 150) * 100)
  );
  const blockchainScore =
    verificationResults.blockchainPhase.verified && verificationResults.blockchainPhase.verified !== 'Failed'
      ? 100
      : verificationResults.blockchainPhase.registered && verificationResults.blockchainPhase.registered !== 'Failed'
        ? 60
        : 0;

  let score = Math.round(
    (biometricScore * 0.5) +
    (identityScore * 0.3) +
    (ocrQualityScore * 0.1) +
    (blockchainScore * 0.1)
  );

  if (!verificationResults.facePhase.faces_match) {
    score = Math.min(score, 35);
  }

  if (!verificationResults.ocrPhase.identity_match?.matched) {
    score = Math.min(score, 65);
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Get trust level label based on score
 */
function getTrustLevel(score) {
  if (score < 50) return 'RISKY';
  if (score < 80) return 'MODERATE';
  return 'HIGHLY TRUSTED';
}

/**
 * AI Fraud Detection - Analyze OCR text for suspicious patterns
 * Returns fraud risk assessment
 */
function analyzeFraudRisk(ocrText, faceMatch, ocrLength, identityMatch = null, biometricConfidence = 0) {
  let riskScore = 0;
  const fraudIndicators = [];

  // Check 1: Very short text (likely incomplete document)
  if (ocrLength < 50) {
    riskScore += 25;
    fraudIndicators.push('Incomplete document - very little text extracted');
  }

  // Check 2: Text readability and structure
  const lines = ocrText.split('\n').filter(l => l.trim());
  if (lines.length < 3) {
    riskScore += 15;
    fraudIndicators.push('Poor document structure - fewer than 3 lines');
  }

  // Check 3: Common ID field keywords present
  const idKeywords = ['name', 'number', 'date', 'expir', 'issued', 'dob', 'birth'];
  const keywordMatches = idKeywords.filter(kw => 
    ocrText.toLowerCase().includes(kw)
  );
  
  if (keywordMatches.length < 2) {
    riskScore += 20;
    fraudIndicators.push('Missing standard ID fields in extracted text');
  }

  // Check 4: Face mismatch is major red flag
  if (!faceMatch) {
    riskScore += 40;
    fraudIndicators.push('CRITICAL: Face mismatch between ID and selfie');
  }

  if (identityMatch && !identityMatch.matched) {
    riskScore += 30;
    fraudIndicators.push(`Entered details do not fully match the ID text: ${identityMatch.missingFields.join(', ')}`);
  }

  if (identityMatch && identityMatch.details?.governmentId && !identityMatch.details.governmentId.matched) {
    riskScore += 15;
    fraudIndicators.push('Government ID number typed by the user was not found in OCR text');
  }

  if (biometricConfidence > 0 && biometricConfidence < 50) {
    riskScore += 15;
    fraudIndicators.push('Biometric similarity is weak even though a face was detected');
  }

  // Check 5: Repetitive or suspicious patterns
  const suspiciousPatterns = /[0-9]{15,}|xxx+|###|====|----/gi;
  if (suspiciousPatterns.test(ocrText)) {
    riskScore += 15;
    fraudIndicators.push('Suspicious patterns detected in OCR text');
  }

  // Check 6: Character encoding issues (high duplicate special chars)
  const specialCharRatio = (ocrText.match(/[^a-zA-Z0-9\s]/g) || []).length / ocrText.length;
  if (specialCharRatio > 0.3) {
    riskScore += 10;
    fraudIndicators.push('Unusual character distribution - possible scanning error');
  }

  // Normalize to 0-100
  riskScore = Math.min(100, riskScore);

  return {
    fraudRiskScore: riskScore,
    isSuspicious: riskScore > 50,
    indicators: fraudIndicators,
    riskLevel: riskScore < 30 ? 'LOW' : riskScore < 70 ? 'MEDIUM' : 'HIGH'
  };
}

/**
 * Register identity on blockchain
 */
async function registerOnBlockchain(userAddress, identityHash) {
  try {
    console.log(`Registering identity on blockchain for ${userAddress}...`);
    
    if (!contract) {
      throw new Error('Contract not initialized - call initializeBlockchain() first');
    }
    
    // Get current nonce
    const nonce = await provider.getTransactionCount(signer.address);
    console.log(`Current nonce: ${nonce}`);
    
    const tx = await contract.adminRegisterIdentity(userAddress, identityHash, { nonce });
    
    if (!tx || typeof tx !== 'object') {
      throw new Error('Contract method returned invalid transaction object');
    }
    
    const txHash = tx.hash || tx.transactionHash || 'pending';
    console.log(`✅ Transaction sent: ${txHash}`);
    
    const receipt = await Promise.race([
      tx.wait(1),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Transaction timeout')), 120000)
      )
    ]);
    
    if (!receipt) {
      throw new Error('Failed to get transaction receipt');
    }
    
    console.log(`✅ Identity registered. Tx: ${receipt.hash}`);
    return receipt;
  } catch (err) {
    console.error('❌ Registration error:', err.message);
    throw err;
  }
}

/**
 * Verify identity on blockchain
 */
async function verifyOnBlockchain(userAddress) {
  try {
    console.log(`Verifying identity on blockchain for ${userAddress}...`);
    
    if (!contract) {
      throw new Error('Contract not initialized - call initializeBlockchain() first');
    }
    
    // Get current nonce - use 'pending' to get the next available nonce
    const nonce = await provider.getTransactionCount(signer.address, 'pending');
    console.log(`Current pending nonce: ${nonce}`);
    
    const tx = await contract.verifyIdentity(userAddress, { nonce });
    
    if (!tx || typeof tx !== 'object') {
      throw new Error('Contract method returned invalid transaction object');
    }
    
    const txHash = tx.hash || tx.transactionHash || 'pending';
    console.log(`✅ Transaction sent: ${txHash}`);
    
    const receipt = await Promise.race([
      tx.wait(1),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Transaction timeout')), 120000)
      )
    ]);
    
    if (!receipt) {
      throw new Error('Failed to get transaction receipt');
    }
    
    console.log(`✅ Identity verified on blockchain. Tx: ${receipt.hash}`);
    return receipt;
  } catch (err) {
    console.error('❌ Verification error:', err.message);
    throw err;
  }
}

// ==================== ROUTES ====================

app.get('/', (req, res) => {
  res.json({
    status: "Backend is running ✅",
    features: [
      "OCR - Extract text from government IDs",
      "Face Matching - Compare ID photo with selfie",
      "Blockchain Integration - Record verification on Ethereum",
      "Decentralized Identifier (DID) - Unique reusable identifier",
      "Trust Score - AI-based confidence scoring (0-100)"
    ]
  });
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Increase timeout for all requests
app.use((req, res, next) => {
  req.setTimeout(300000); // 5 minutes
  res.setTimeout(300000);
  next();
});

/**
 * GET /test
 * Quick test endpoint
 */
app.get('/test', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Backend is responding',
    timestamp: new Date().toISOString()
  });
});

/**
 * GET /blockchain/status
 * Check blockchain connection status
 */
app.get('/blockchain/status', async (req, res) => {
  try {
    if (!provider) {
      return res.status(503).json({
        status: 'offline',
        error: 'Provider not initialized',
        rpc_url: RPC_URL
      });
    }

    const blockNumber = await provider.getBlockNumber();
    const network = await provider.getNetwork();
    
    res.json({
      status: 'online',
      network: network.name,
      chainId: Number(network.chainId),
      blockNumber: Number(blockNumber),
      contractAddress: CONTRACT_ADDRESS,
      rpc_url: RPC_URL
    });
  } catch (err) {
    res.status(503).json({
      status: 'offline',
      error: err.message,
      rpc_url: RPC_URL
    });
  }
});

/**
 * POST /verify
 * Full identity verification workflow
 */
app.post('/verify', upload.fields([
  { name: 'id', maxCount: 1 },
  { name: 'selfie', maxCount: 1 }
]), async (req, res) => {
  console.log('\n🔍 [REQUEST] Verification endpoint called');
  console.log(`   Files received: id=${!!req.files?.id}, selfie=${!!req.files?.selfie}`);
  console.log(`   Address: ${req.body.address}`);
  const enteredIdentity = {
    fullName: String(req.body.fullName || '').trim(),
    dateOfBirth: String(req.body.dateOfBirth || '').trim(),
    governmentId: String(req.body.governmentId || '').trim(),
    documentType: String(req.body.documentType || '').trim()
  };
  
  let userAddress;
  try {
    userAddress = req.body.address
      ? ethers.getAddress(req.body.address)
      : ethers.getAddress('0x1234567890123456789012345678901234567890');
  } catch {
    return res.status(400).json({
      success: false,
      message: 'A valid wallet address is required'
    });
  }
  
  try {
    console.log('\n========== VERIFICATION STARTED ==========');
    console.log(`User: ${userAddress}`);
    console.log(`Entered identity fields present: name=${!!enteredIdentity.fullName}, dob=${!!enteredIdentity.dateOfBirth}, id=${!!enteredIdentity.governmentId}`);

    // ===== STEP 1: Validate files =====
    if (!req.files || !req.files.id || !req.files.selfie) {
      console.error('❌ Missing files');
      return res.status(400).json({
        success: false,
        message: "Both ID and selfie files are required"
      });
    }

    const idFilePath = req.files.id[0].path;
    const selfieFilePath = req.files.selfie[0].path;

    console.log('✅ Files received');
    console.log(`   ID file: ${idFilePath}`);
    console.log(`   Selfie file: ${selfieFilePath}`);

    // ===== STEP 2: Extract text from ID using OCR =====
    console.log('\n--- Phase 1: OCR Text Extraction ---');
    console.log('Starting OCR on ID file...');
    let ocrData;
    try {
      ocrData = await extractIDText(idFilePath);
      
      // Check if OCR returned an error marker
      if (ocrData.error) {
        console.warn(`⚠️  OCR returned error: ${ocrData.errorMessage}`);
        console.log('📝 Continuing with fraud detection and face matching...');
      } else {
        console.log(`✅ OCR Complete - Extracted ${ocrData.doc_length} characters`);
      }
    } catch (ocrErr) {
      console.error('❌ OCR critical error:', ocrErr.message);
      // Set a fallback but continue
      ocrData = {
        raw_text: 'OCR processing encountered an error',
        processed_lines: [],
        doc_length: 0,
        error: true,
        errorMessage: ocrErr.message
      };
      console.log('📝 Using fallback OCR data and continuing...');
    }

    // ===== STEP 3: Extract face descriptors =====
    console.log('\n--- Phase 2: Face Detection & Extraction ---');
    let idFaceDetected = false;
    let selfieFaceDetected = false;
    let idDescriptor = null;
    let selfieDescriptor = null;
    let idDetectionHistory = [];
    let selfieDetectionHistory = [];
    let faceDistance = null;
    let facesMatch = false;
    let faceMatchDetails = { match: false, nearMatch: false, distance: null, threshold: 0.68, state: 'UNKNOWN' };

    // Detect face in ID
    try {
      console.log('🔍 Detecting face in ID...');
      const idResult = await detectFaceDescriptor(idFilePath, 'ID');
      idFaceDetected = idResult.detected;
      idDescriptor = idResult.descriptor;
      idDetectionHistory = idResult.history || [];
      console.log(`✅ ID face detection result: ${idFaceDetected ? 'SUCCESS' : 'FAILED'}`);
      console.log(`   ID descriptor length: ${idDescriptor ? idDescriptor.length : 'null'}`);
    } catch (err) {
      console.error('❌ ID face detection error:', err.message);
      console.error('   Stack:', err.stack?.substring(0, 300));
    }

    // Detect face in selfie
    try {
      console.log('🔍 Detecting face in selfie...');
      const selfieResult = await detectFaceDescriptor(selfieFilePath, 'Selfie');
      selfieFaceDetected = selfieResult.detected;
      selfieDescriptor = selfieResult.descriptor;
      selfieDetectionHistory = selfieResult.history || [];
      console.log(`✅ Selfie face detection result: ${selfieFaceDetected ? 'SUCCESS' : 'FAILED'}`);
      console.log(`   Selfie descriptor length: ${selfieDescriptor ? selfieDescriptor.length : 'null'}`);
    } catch (err) {
      console.error('❌ Selfie face detection error:', err.message);
      console.error('   Stack:', err.stack?.substring(0, 300));
    }

    // ===== STEP 4: Compare faces =====
    console.log('\n--- Phase 3: Face Matching ---');
    if (idDescriptor && selfieDescriptor) {
      try {
        const faceMatchResult = compareFaces(idDescriptor, selfieDescriptor);
        faceDistance = faceMatchResult.distance;
        const nearMatch = faceMatchResult.nearMatch;
        facesMatch = faceMatchResult.match;

        console.log(`Face comparison: ${facesMatch ? '✅ MATCH' : '❌ NO MATCH'}${nearMatch ? ' (NEAR)' : ''}`);
        console.log(`Face distance: ${faceDistance?.toFixed(4) || 'null'}`);

        // For trace, include near-match in facePhase
        faceMatchDetails = {
          ...faceMatchResult,
          state: faceMatchResult.match ? 'MATCH' : nearMatch ? 'NEAR_MATCH' : 'NO_MATCH'
        };
      } catch (err) {
        console.error('Face comparison error:', err.message);
        facesMatch = false;
      }
    } else {
      console.log('⚠️  Cannot compare faces - one or both faces not detected');
      console.log(`   ID descriptor: ${idDescriptor ? 'present' : 'missing'}`);
      console.log(`   Selfie descriptor: ${selfieDescriptor ? 'present' : 'missing'}`);
      facesMatch = false;
    }

    // ===== FACE PASSING RULES =====
    const facePhaseComplete = idFaceDetected && selfieFaceDetected;
    const facePhaseMatched = facePhaseComplete && facesMatch;

    if (!facePhaseComplete) {
      console.log('❌ Face detection failed in one or both images. Face verification cannot fully pass.');
    } else if (!facesMatch) {
      console.log('⚠️ Face detected in both but not matched; requires manual review.');
    } else {
      console.log('✅ Face detected and matched successfully.');
    }

    // ===== STEP 4B: Match entered information with OCR text =====
    console.log('\n--- Phase 3B: Identity Field Matching ---');
    const identityMatch = matchEnteredIdentity(ocrData, enteredIdentity);
    console.log(`Identity field match: ${identityMatch.matched ? 'MATCH' : 'PARTIAL/FAILED'}`);
    console.log(`Matched fields: ${identityMatch.matchedFields.join(', ') || 'none'}`);
    console.log(`Missing fields: ${identityMatch.missingFields.join(', ') || 'none'}`);
    const verificationEligible = facePhaseMatched && identityMatch.matched;

    // ===== STEP 5: Generate identity hash =====
    console.log('\n--- Phase 4: Identity Hash Generation ---');
    const identityHash = generateIdentityHash(ocrData);
    console.log(`Identity Hash: ${identityHash}`);

    // ===== STEP 6: Register on blockchain =====
    console.log('\n--- Phase 5: Blockchain Registration ---');
    let registerTx = null;
    let registerError = null;

    if (verificationEligible) {
      try {
        registerTx = await registerOnBlockchain(userAddress, identityHash);
        console.log('✅ Registered on blockchain');
      } catch (blockchainErr) {
        registerError = blockchainErr.message;
        console.error('Blockchain registration failed:', registerError);
      }
    } else {
      registerError = 'Skipped because biometric or identity-field verification failed';
      console.warn('⚠️ Skipping blockchain registration due to face verification restrictions');
    }

    // ===== STEP 7: Verify on blockchain =====
    console.log('\n--- Phase 6: Blockchain Verification ---');
    let verifyTx = null;
    let verifyError = null;

    if (verificationEligible && registerTx) {
      try {
        verifyTx = await verifyOnBlockchain(userAddress);
        console.log('✅ Verified on blockchain');
      } catch (verifyErr) {
        verifyError = verifyErr.message;
        console.error('Blockchain verification failed:', verifyError);
      }
    } else {
      verifyError = 'Skipped because biometric or identity-field verification failed, or registration failed';
      console.warn('⚠️ Skipping blockchain verification due to face/registration failure');
    }

    // Cleanup uploaded files AFTER response (don't wait, just queue it)
    setImmediate(() => {
      fs.unlink(idFilePath, (err) => {
        if (err) console.log('File cleanup: ID file removal failed');
      });
      fs.unlink(selfieFilePath, (err) => {
        if (err) console.log('File cleanup: Selfie file removal failed');
      });
    });

    // ===== Build verification results object =====
    const biometricConfidence = getBiometricConfidence(faceDistance, facesMatch);
    const fraudAnalysis = analyzeFraudRisk(
      ocrData.raw_text,
      facesMatch,
      ocrData.doc_length,
      identityMatch,
      biometricConfidence
    );

    console.log('🔍 DEBUG: Building verification results...');
    console.log(`   idFaceDetected: ${idFaceDetected}`);
    console.log(`   selfieFaceDetected: ${selfieFaceDetected}`);
    console.log(`   facesMatch: ${facesMatch}`);
    console.log(`   faceDistance: ${faceDistance}`);

    const verificationResultsData = {
      ocrPhase: {
        success: ocrData.doc_length > 50,
        extracted_text_length: ocrData.doc_length,
        lines_processed: ocrData.processed_lines.length,
        extracted_text: ocrData.raw_text.substring(0, 500),
        identity_match: identityMatch
      },
      facePhase: {
        id_faces_count: idFaceDetected ? 1 : 0,
        selfie_faces_count: selfieFaceDetected ? 1 : 0,
        faces_detected: idFaceDetected && selfieFaceDetected,
        faces_match: facesMatch,
        match_distance: faceDistance ? parseFloat(faceDistance.toFixed(4)) : null,
        biometric_confidence: biometricConfidence,
        match_details: faceMatchDetails,
        id_detection_history: idDetectionHistory,
        selfie_detection_history: selfieDetectionHistory
      },
      blockchainPhase: {
        registered: registerTx ? registerTx.hash : 'Failed',
        registered_error: registerError,
        verified: verifyTx ? verifyTx.hash : 'Failed',
        verified_error: verifyError,
        contract_address: CONTRACT_ADDRESS
      },
      fraudDetection: fraudAnalysis
    };

    // ===== STEP 8: Generate DID and Trust Score =====
    console.log('\n--- Phase 7: DID Generation & Trust Scoring ---');
    const did = generateDID(userAddress, identityHash);
    console.log('🔍 DEBUG: About to calculate trust score...');
    const trustScore = calculateTrustScore(verificationResultsData);
    const trustLevel = getTrustLevel(trustScore);
    console.log(`✅ DID Generated: ${did}`);
    console.log(`✅ Trust Score: ${trustScore}/100 (${trustLevel})`);

    console.log('\n========== VERIFICATION SUCCESSFUL ==========\n');

    // Prepare final response
    const verificationGeoStatus = verificationEligible ? 'SUCCESS' : 'FAILED';

    const finalResponse = {
      success: verificationEligible,
      message: verificationEligible
        ? "✅ Identity verified and recorded on blockchain!"
        : "❌ Identity verification failed because the biometric match or entered identity details did not match the ID.",
      details: {
        userAddress,
        identityHash,
        decentralizedIdentifier: {
          did,
          description: "Unique identifier for future verifications without re-uploading documents"
        },
        trustScore: {
          score: trustScore,
          level: trustLevel,
          range: {
            risky: "0-50",
            moderate: "50-80",
            highlyTrusted: "80-100"
          }
        },
        ...verificationResultsData
      },
      timestamp: new Date().toISOString()
    };

    // Send response
    console.log('📤 [RESPONSE] Sending verification result...');
    res.json(finalResponse);
    console.log('✅ [RESPONSE] Sent successfully');

  } catch (err) {
    console.error('❌ [ERROR] Verification failed');
    console.error('   Message:', err.message);
    if (err.stack) console.error('   Stack:', err.stack.substring(0, 200));

    // Cleanup files on error
    if (req.files?.id?.[0]?.path) {
      fs.unlink(req.files.id[0].path, () => {});
    }
    if (req.files?.selfie?.[0]?.path) {
      fs.unlink(req.files.selfie[0].path, () => {});
    }

    // Make sure we send an error response
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: `Verification failed: ${err.message}`,
        error_phase: err.message.split(':')[0]
      });
    }
  }
});

/**
 * GET /status/:address
 * Check verification status on blockchain
 */
app.get('/status/:address', async (req, res) => {
  try {
    const address = ethers.getAddress(req.params.address);
    const status = await contract.getStatus(address);
    
    res.json({
      address,
      verified: status,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(400).json({
      error: err.message
    });
  }
});

// ==================== SERVER STARTUP ====================

async function startServer() {
  try {
    // Initialize face-api
    await initializeFaceAPI();

    // Initialize blockchain connection
    try {
      await initializeBlockchain();
    } catch (err) {
      console.error('❌ FATAL: Blockchain initialization failed');
      console.error('   Error:', err.message);
      console.error('   RPC URL:', RPC_URL);
      console.error('   Start Hardhat with: npx hardhat node');
      process.exit(1);  // Stop server
    }

    app.listen(5000, () => {
      console.log('🚀 Verification Backend running on port 5000');
      console.log('Features:');
      console.log('  - OCR: Extract text from government IDs');
      console.log('  - Face Matching: Compare ID photo with selfie');
      console.log('  - Blockchain: Record verification on Ethereum (localhost)');
    });

  } catch (err) {
    console.error('❌ Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
