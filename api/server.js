const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const axios = require('axios');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// Database
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://admin:admin123@localhost:5432/followup'
});

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-key';

// Initialize tables
async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        name VARCHAR(255),
        phone VARCHAR(50),
        whatsapp_connected BOOLEAN DEFAULT false,
        whatsapp_number VARCHAR(50),
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS leads (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id),
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(50),
        email VARCHAR(255),
        company VARCHAR(255),
        status VARCHAR(50) DEFAULT 'novo',
        source VARCHAR(100) DEFAULT 'whatsapp',
        notes TEXT,
        last_message TEXT,
        last_contact_at TIMESTAMP,
        next_followup_at TIMESTAMP,
        ai_auto_respond BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        lead_id UUID REFERENCES leads(id),
        direction VARCHAR(20) NOT NULL,
        content TEXT NOT NULL,
        ai_generated BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    console.log('✅ Database initialized');
  } finally {
    client.release();
  }
}

// Auth middleware
const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Token required' });
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// Routes

// Register
app.post('/api/auth/register', async (req, res) => {
  const { email, password, name } = req.body;
  
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (id, email, password, name) VALUES (gen_random_uuid(), $1, $2, $3) RETURNING id, email, name',
      [email, hashedPassword, name]
    );
    
    const user = result.rows[0];
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    
    res.json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      res.status(400).json({ error: 'Email already registered' });
    } else {
      res.status(500).json({ error: err.message });
    }
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    
    if (!user || !await bcrypt.compare(password, user.password)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email, name: user.name, whatsapp_connected: user.whatsapp_connected } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get leads
app.get('/api/leads', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM leads WHERE user_id = $1 ORDER BY last_contact_at DESC NULLS LAST',
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create lead
app.post('/api/leads', authMiddleware, async (req, res) => {
  const { name, phone, email, company, status, notes } = req.body;
  
  try {
    const result = await pool.query(
      `INSERT INTO leads (id, user_id, name, phone, email, company, status, notes, next_followup_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '2 days')
       RETURNING *`,
      [req.userId, name, phone, email, company, status || 'novo', notes]
    );
    
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Webhook from Evolution API (WhatsApp)
app.post('/webhook/whatsapp', async (req, res) => {
  const { event, data, instance } = req.body;
  
  console.log('📩 WhatsApp webhook:', event, data);
  
  try {
    // Find user by instance
    const userResult = await pool.query(
      'SELECT id FROM users WHERE whatsapp_number = $1 OR id = (SELECT user_id FROM leads WHERE phone = $2 LIMIT 1)',
      [instance, data.sender]
    );
    
    const userId = userResult.rows[0]?.id;
    if (!userId) {
      console.log('⚠️ User not found for:', data.sender);
      return res.json({ success: true });
    }
    
    // Check if lead exists
    let leadResult = await pool.query(
      'SELECT * FROM leads WHERE user_id = $1 AND phone = $2',
      [userId, data.sender]
    );
    
    let lead = leadResult.rows[0];
    
    // Create lead if doesn't exist
    if (!lead) {
      const newLead = await pool.query(
        `INSERT INTO leads (user_id, name, phone, source, last_message, last_contact_at, next_followup_at)
         VALUES ($1, $2, $3, 'whatsapp', $4, NOW(), NOW() + INTERVAL '1 day')
         RETURNING *`,
        [userId, data.senderName || `WhatsApp ${data.sender.slice(-4)}`, data.sender, data.message]
      );
      lead = newLead.rows[0];
      console.log('✅ New lead created:', lead.id);
    } else {
      // Update existing lead
      await pool.query(
        `UPDATE leads SET last_message = $1, last_contact_at = NOW(), next_followup_at = NOW() + INTERVAL '1 day'
         WHERE id = $2`,
        [data.message, lead.id]
      );
    }
    
    // Store message
    await pool.query(
      'INSERT INTO messages (lead_id, direction, content) VALUES ($1, $2, $3)',
      [lead.id, 'incoming', data.message]
    );
    
    // Auto-respond with AI if enabled
    if (lead.ai_auto_respond && process.env.OPENAI_API_KEY) {
      // Call AI to generate response
      const aiResponse = await generateAIResponse(data.message, lead);
      
      // Send via Evolution API
      await sendWhatsAppMessage(instance, data.sender, aiResponse);
      
      // Store AI message
      await pool.query(
        'INSERT INTO messages (lead_id, direction, content, ai_generated) VALUES ($1, $2, $3, true)',
        [lead.id, 'outgoing', aiResponse]
      );
    }
    
    res.json({ success: true, leadId: lead.id });
  } catch (err) {
    console.error('❌ Webhook error:', err);
    res.status(500).json({ error: err.message });
  }
});

// AI Response generator
async function generateAIResponse(message, lead) {
  try {
    const response = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o-mini',
      messages: [{
        role: 'system',
        content: 'Você é um assistente de vendas profissional. Responda de forma amigável e objetiva em português. Máximo 2 linhas.'
      }, {
        role: 'user',
        content: `Cliente: ${message}\n\nResponda como um vendedor profissional.`
      }],
      max_tokens: 150
    }, {
      headers: { 'Authorization': `Bearer ${process.env.OPENAI_API_KEY}` }
    });
    
    return response.data.choices[0].message.content;
  } catch (err) {
    console.error('❌ AI error:', err);
    return 'Obrigado pelo contato! Retornaremos em breve.';
  }
}

// Send WhatsApp message via Evolution API
async function sendWhatsAppMessage(instance, phone, message) {
  try {
    await axios.post(`${process.env.EVOLUTION_API_URL}/message/sendText/${instance}`, {
      number: phone,
      text: message
    }, {
      headers: { 'apikey': process.env.EVOLUTION_API_KEY }
    });
  } catch (err) {
    console.error('❌ Send message error:', err);
  }
}

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Init and start
initDB().then(() => {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`🚀 API running on port ${PORT}`);
  });
}).catch(err => {
  console.error('❌ Failed to start:', err);
  process.exit(1);
});
