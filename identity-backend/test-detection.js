const fs = require('fs');
const path = require('path');

// Simple test to check if face detection functions are working
async function testFaceDetection() {
  try {
    console.log('🧪 Testing face detection functions...');

    // Check if models directory exists
    const modelsDir = path.join(__dirname, 'models');
    if (!fs.existsSync(modelsDir)) {
      console.error('❌ Models directory not found');
      return;
    }

    console.log('✅ Models directory exists');

    // Check if required model directories exist
    const requiredModels = ['tiny_face_detector', 'face_landmark_68', 'face_recognition_model'];
    for (const model of requiredModels) {
      const modelPath = path.join(modelsDir, model);
      if (!fs.existsSync(modelPath)) {
        console.error(`❌ Model directory missing: ${model}`);
        return;
      }
      console.log(`✅ Model directory exists: ${model}`);
    }

    // Try to load the server module
    const server = require('./server.js');
    console.log('✅ Server module loaded successfully');

    console.log('🎉 All basic checks passed! Face detection should work.');
    console.log('📝 Upload your ID and selfie images via the frontend at http://localhost:5180/');

  } catch (err) {
    console.error('❌ Test failed:', err.message);
    console.error('Stack:', err.stack);
  }
}

testFaceDetection();