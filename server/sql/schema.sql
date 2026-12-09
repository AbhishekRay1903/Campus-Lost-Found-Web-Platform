CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  role ENUM('Student', 'Faculty', 'Admin') NOT NULL DEFAULT 'Student',
  department VARCHAR(120),
  email VARCHAR(160) NOT NULL UNIQUE,
  contact VARCHAR(30),
  password_hash VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  item_name VARCHAR(120) NOT NULL,
  category ENUM('Electronics', 'Books', 'ID Cards', 'Accessories', 'Others') NOT NULL,
  description TEXT,
  item_date DATE NOT NULL,
  location VARCHAR(160) NOT NULL,
  status ENUM('Lost', 'Found', 'Claimed') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reports (
  report_id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL,
  report_type ENUM('Lost', 'Found') NOT NULL,
  report_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reported_by_user_id INT NOT NULL,
  contact_details VARCHAR(255),
  approval_status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending',
  reviewed_by_admin VARCHAR(120),
  reviewed_at TIMESTAMP NULL,
  review_notes TEXT,
  FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
  FOREIGN KEY (reported_by_user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS claims (
  claim_id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL,
  claimed_by_user_id INT NOT NULL,
  claim_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  verification_status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Pending',
  approval_status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending',
  approved_by_admin VARCHAR(120),
  notes TEXT,
  FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
  FOREIGN KEY (claimed_by_user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE INDEX idx_items_search ON items(status, category, item_date);
CREATE INDEX idx_items_name_location ON items(item_name, location);
