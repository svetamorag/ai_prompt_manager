const express = require('express');
const { Firestore, FieldValue } = require('@google-cloud/firestore');
const path = require('path');
const fs = require('fs');
const rateLimit = require('express-rate-limit');

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

const debugLog = (message, data = {}) => {
  if (process.env.DEBUG_LOGS === 'TRUE') {
    console.log(JSON.stringify({
      severity: 'DEBUG',
      message,
      ...data,
      timestamp: new Date().toISOString()
    }));
  }
};

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
});

const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit each IP to 20 write requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many write requests, please try again later',
});

app.use('/api', generalLimiter);

// Import and use IAP verification middleware
// Middleware to get user email from IAP header
app.use('/api', (req, res, next) => {
  const emailHeader = req.headers['x-goog-authenticated-user-email'];
  if (emailHeader) {
    req.userEmail = emailHeader.replace(/^.*:/, '');
    debugLog('User logged in / accessed API', { user: req.userEmail, path: req.path, method: req.method });
    next();
  } else {
    res.status(403).send('Missing authentication header');
  }
});

// CSRF protection for write routes
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return res.status(403).json({ error: 'CSRF protection: Origin mismatch' });
        }
      } catch (e) {
        return res.status(400).json({ error: 'Invalid Origin header' });
      }
    }
  }
  next();
});

// Content-Type validation for write routes
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT'].includes(req.method)) {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Content-Type must be application/json' });
    }
  }
  next();
});

// Initialize Firestore
const db = new Firestore({
  databaseId: 'prompts-db',
  projectId: process.env.PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT
});

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Explicitly serve index.html for the root path
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API Endpoints

// Get current user info
app.get('/api/user', (req, res) => {
  res.json({ email: req.userEmail });
});

// Get all prompts (personal and shared)
app.get('/api/prompts', async (req, res) => {
  try {
    const userEmail = req.userEmail;
    debugLog('Fetching prompts started', { user: userEmail });
    
    // Get personal prompts
    const personalSnapshot = await db.collection('prompts')
      .where('owner', '==', userEmail)
      .get();
      
    debugLog('Fetched personal prompts', { user: userEmail, count: personalSnapshot.size });
      
    // Get shared prompts
    const sharedSnapshot = await db.collection('prompts')
      .where('sharedWith', 'array-contains', userEmail)
      .where('deleted', '==', false)
      .get();
      
    debugLog('Fetched shared prompts', { user: userEmail, count: sharedSnapshot.size });
      
    const prompts = [];
    
    personalSnapshot.forEach(doc => {
      prompts.push({ id: doc.id, ...doc.data(), isOwner: true });
    });
    
    sharedSnapshot.forEach(doc => {
      const data = doc.data();
      delete data.useCount;
      delete data.lastUsed;
      prompts.push({ id: doc.id, ...data, isOwner: false });
    });
    
    debugLog('Prompts fetched successfully', { user: userEmail, total: prompts.length });
    res.json(prompts);
  } catch (error) {
    console.error('Error fetching prompts:', error);
    res.status(500).json({ error: 'Failed to fetch prompts' });
  }
});

// Batch delete prompts
app.post('/api/prompts/batch-delete', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { ids } = req.body; // Array of IDs
    
    if (!Array.isArray(ids)) {
      return res.status(400).json({ error: 'Invalid input, expected array of IDs' });
    }
    
    const batch = db.batch();
    
    // Fetch all prompts in parallel
    const promptDocs = await Promise.all(ids.map(id => db.collection('prompts').doc(id).get()));
    
    const hardDeleteIds = [];
    
    promptDocs.forEach(doc => {
      if (doc.exists && doc.data().owner === userEmail) {
        const data = doc.data();
        if (data.deleted) {
          hardDeleteIds.push(doc.id);
          batch.delete(doc.ref);
        } else {
          batch.update(doc.ref, { deleted: true, deletedAt: Firestore.Timestamp.now() });
        }
      }
    });
    
    // Fetch versions ONLY for prompts being hard deleted
    const versionsSnapshots = await Promise.all(hardDeleteIds.map(id => 
      db.collection('prompt_versions').where('promptId', '==', id).get()
    ));
    
    versionsSnapshots.forEach(snapshot => {
      snapshot.forEach(vDoc => {
        batch.delete(vDoc.ref);
      });
    });
    
    await batch.commit();
    res.json({ success: true });
  } catch (error) {
    console.error('Error batch deleting prompts:', error);
    res.status(500).json({ error: 'Failed to batch delete prompts' });
  }
});

// Get a single prompt by ID
app.get('/api/prompts/:id', async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    debugLog('Fetching single prompt', { user: userEmail, promptId: id });
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    const data = doc.data();
    const isOwner = data.owner === userEmail;
    const isShared = data.sharedWith && data.sharedWith.includes(userEmail);
    
    if (!isOwner && !isShared) {
      debugLog('Permission denied for prompt', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    debugLog('Prompt fetched successfully', { user: userEmail, promptId: id });
    res.json({ id: doc.id, ...data, isOwner });
  } catch (error) {
    console.error('Error fetching prompt:', error);
    res.status(500).json({ error: 'Failed to fetch prompt' });
  }
});

// Create a new prompt
app.post('/api/prompts', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { title, content } = req.body;
    debugLog('Creating prompt started', { user: userEmail, title });
    
    if (!title || title.length > 200) {
      return res.status(400).json({ error: 'Title is required and must be less than 200 characters' });
    }
    if (!content || content.length > 50000) {
      return res.status(400).json({ error: 'Content is required and must be less than 50,000 characters' });
    }
    
    const promptData = {
      owner: userEmail,
      title,
      content,
      version: 1,
      sharedWith: [],
      deleted: false,
      createdAt: Firestore.Timestamp.now(),
      updatedAt: Firestore.Timestamp.now()
    };
    
    const docRef = await db.collection('prompts').add(promptData);
    
    // Save initial version
    await db.collection('prompt_versions').add({
      promptId: docRef.id,
      version: 1,
      content,
      createdAt: Firestore.Timestamp.now()
    });
    
    debugLog('Prompt created successfully', { user: userEmail, promptId: docRef.id });
    res.status(201).json({ id: docRef.id, ...promptData });
  } catch (error) {
    console.error('Error creating prompt:', error);
    res.status(500).json({ error: 'Failed to create prompt' });
  }
});

// Update a prompt (creates a new version)
app.put('/api/prompts/:id', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    const { title, content, lastUsed, useCount } = req.body;
    debugLog('Updating prompt started', { user: userEmail, promptId: id });
    
    if (title !== undefined && title.length > 200) {
      return res.status(400).json({ error: 'Title must be less than 200 characters' });
    }
    if (content !== undefined && content.length > 50000) {
      return res.status(400).json({ error: 'Content must be less than 50,000 characters' });
    }
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for update', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    const data = doc.data();
    
    if (data.owner !== userEmail) {
      debugLog('Permission denied for update', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    const updateData = {};
    let contentChanged = false;
    
    if (title !== undefined && title !== data.title) {
      updateData.title = title;
      contentChanged = true;
    }
    if (content !== undefined && content !== data.content) {
      updateData.content = content;
      contentChanged = true;
    }
    
    let newVersion = data.version;
    
    if (contentChanged) {
      newVersion = data.version + 1;
      updateData.version = newVersion;
      updateData.updatedAt = Firestore.Timestamp.now();
      
      // Save new version
      await db.collection('prompt_versions').add({
        promptId: id,
        version: newVersion,
        content: content || data.content,
        createdAt: Firestore.Timestamp.now()
      });
      debugLog('New version created', { user: userEmail, promptId: id, version: newVersion });
    }
    
    await docRef.update(updateData);
    
    debugLog('Prompt updated successfully', { user: userEmail, promptId: id });
    res.json({ id, title: title || data.title, content: content || data.content, version: newVersion });
  } catch (error) {
    console.error('Error updating prompt:', error);
    res.status(500).json({ error: 'Failed to update prompt' });
  }
});

// Track usage of a prompt
app.post('/api/prompts/:id/track-usage', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    const data = doc.data();
    // Allow owner or shared users to track usage
    if (data.owner !== userEmail && (!data.sharedWith || !data.sharedWith.includes(userEmail))) {
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    await docRef.update({
      useCount: FieldValue.increment(1),
      lastUsed: Firestore.Timestamp.now()
    });
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error tracking usage:', error);
    res.status(500).json({ error: 'Failed to track usage' });
  }
});

// Soft delete a prompt
app.delete('/api/prompts/:id', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    debugLog('Deleting prompt started', { user: userEmail, promptId: id });
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for deletion', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    if (doc.data().owner !== userEmail) {
      debugLog('Permission denied for deletion', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    const data = doc.data();
    if (data.deleted) {
      const batch = db.batch();
      batch.delete(docRef);
      
      const versionsSnapshot = await db.collection('prompt_versions')
        .where('promptId', '==', id)
        .get();
        
      versionsSnapshot.forEach(vDoc => {
        batch.delete(vDoc.ref);
      });
      
      await batch.commit();
      debugLog('Prompt hard deleted successfully', { user: userEmail, promptId: id });
      return res.json({ success: true, hardDelete: true });
    }
    
    await docRef.update({
      deleted: true,
      deletedAt: Firestore.Timestamp.now()
    });
    debugLog('Prompt deleted successfully (soft delete)', { user: userEmail, promptId: id });
    res.json({ success: true, trash: true });
  } catch (error) {
    console.error('Error deleting prompt:', error);
    res.status(500).json({ error: 'Failed to delete prompt' });
  }
});






// Get version history
app.get('/api/prompts/:id/versions', async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    debugLog('Fetching version history started', { user: userEmail, promptId: id });
    
    const doc = await db.collection('prompts').doc(id).get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for versions', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    const data = doc.data();
    // Allow owner or shared users to see versions
    if (data.owner !== userEmail && !data.sharedWith.includes(userEmail)) {
      debugLog('Permission denied for versions', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    const limit = parseInt(req.query.limit) || 20;
    const startAfter = req.query.startAfter ? parseInt(req.query.startAfter) : null;

    let query = db.collection('prompt_versions')
      .where('promptId', '==', id)
      .orderBy('version', 'desc')
      .limit(limit);

    if (startAfter !== null) {
      query = query.startAfter(startAfter);
    }

    const versionsSnapshot = await query.get();
      
    const versions = [];
    versionsSnapshot.forEach(doc => {
      versions.push({ id: doc.id, ...doc.data() });
    });
    
    debugLog('Versions fetched successfully', { user: userEmail, promptId: id, count: versions.length });
    res.json(versions);
  } catch (error) {
    console.error('Error fetching versions:', error);
    res.status(500).json({ error: 'Failed to fetch versions' });
  }
});

// Share a prompt
app.post('/api/prompts/:id/share', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    const { emailToShare } = req.body;
    debugLog('Sharing prompt started', { user: userEmail, promptId: id, shareWith: emailToShare });
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailToShare)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for share', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    const data = doc.data();
    if (data.owner !== userEmail) {
      debugLog('Permission denied for share', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    if (data.sharedWith && data.sharedWith.length >= 50) {
      debugLog('Share limit reached', { user: userEmail, promptId: id });
      return res.status(400).json({ error: 'Maximum share limit reached (50 users)' });
    }
    
    await docRef.update({
      sharedWith: Firestore.FieldValue.arrayUnion(emailToShare)
    });
    
    debugLog('Prompt shared successfully', { user: userEmail, promptId: id, shareWith: emailToShare });
    res.json({ success: true });
  } catch (error) {
    console.error('Error sharing prompt:', error);
    res.status(500).json({ error: 'Failed to share prompt' });
  }
});

// Unshare a prompt from all users
app.post('/api/prompts/:id/unshare-all', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    debugLog('Unsharing prompt started', { user: userEmail, promptId: id });
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for unshare', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    if (doc.data().owner !== userEmail) {
      debugLog('Permission denied for unshare', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    await docRef.update({
      sharedWith: []
    });
    
    debugLog('Prompt unshared successfully', { user: userEmail, promptId: id });
    res.json({ success: true });
  } catch (error) {
    console.error('Error unsharing prompt:', error);
    res.status(500).json({ error: 'Failed to unshare prompt' });
  }
});

// Restore a prompt from trash
app.post('/api/prompts/:id/restore', writeLimiter, async (req, res) => {
  try {
    const userEmail = req.userEmail;
    const { id } = req.params;
    debugLog('Restoring prompt started', { user: userEmail, promptId: id });
    
    const docRef = db.collection('prompts').doc(id);
    const doc = await docRef.get();
    
    if (!doc.exists) {
      debugLog('Prompt not found for restore', { user: userEmail, promptId: id });
      return res.status(404).json({ error: 'Prompt not found' });
    }
    
    if (doc.data().owner !== userEmail) {
      debugLog('Permission denied for restore', { user: userEmail, promptId: id });
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    await docRef.update({
      deleted: false,
      deletedAt: FieldValue.delete()
    });
    
    debugLog('Prompt restored successfully', { user: userEmail, promptId: id });
    res.json({ success: true });
  } catch (error) {
    console.error('Error restoring prompt:', error);
    res.status(500).json({ error: 'Failed to restore prompt' });
  }
});



const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
