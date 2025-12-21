import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TreasuryData {
  id: string;
  name: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [treasuryData, setTreasuryData] = useState<TreasuryData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newData, setNewData] = useState({ name: "", value1: "", value2: "", description: "" });
  const [selectedData, setSelectedData] = useState<TreasuryData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, avgValue1: 0, avgValue2: 0 });
  const [history, setHistory] = useState<Array<{ action: string; timestamp: number; data: string }>>([]);
  const [realtimeData, setRealtimeData] = useState({ lastUpdate: Date.now(), activeConnections: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization failed." });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  useEffect(() => {
    if (treasuryData.length > 0) {
      const total = treasuryData.length;
      const verified = treasuryData.filter(d => d.isVerified).length;
      const avgValue1 = treasuryData.reduce((sum, d) => sum + d.publicValue1, 0) / total;
      const avgValue2 = treasuryData.reduce((sum, d) => sum + d.publicValue2, 0) / total;
      setStats({ total, verified, avgValue1, avgValue2 });
    }
  }, [treasuryData]);

  useEffect(() => {
    const interval = setInterval(() => {
      setRealtimeData(prev => ({
        lastUpdate: Date.now(),
        activeConnections: Math.floor(Math.random() * 100) + 50
      }));
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setTreasuryData([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const dataList: TreasuryData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          dataList.push({
            id: businessId,
            name: businessData.name,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setTreasuryData(dataList);
      addHistory("Data loaded", `Loaded ${dataList.length} entries`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data from blockchain" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTreasuryData([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const addHistory = (action: string, data: string) => {
    setHistory(prev => [{
      action,
      timestamp: Date.now(),
      data
    }, ...prev.slice(0, 9)]);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ visible: true, status: "error", message: "Please connect your wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ visible: true, status: "error", message: "Please wait for FHEVM initialization" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createData = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE encryption..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      const intValue = parseInt(newData.value1) || 0;
      const businessId = `data-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, intValue);
      const tx = await contract.createBusinessData(
        businessId,
        newData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newData.value2) || 0,
        0,
        newData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Data created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      addHistory("Data created", `ID: ${businessId}, Name: ${newData.name}`);
      setShowCreateModal(false);
      setNewData({ name: "", value1: "", value2: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreating(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ visible: true, status: "error", message: "Please connect your wallet to decrypt" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified on-chain" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      addHistory("Data decrypted", `ID: ${businessId}, Value: ${clearValue}`);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Data is already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ visible: true, status: "error", message: "Decryption failed: " + (e.message || "Unknown error") });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading DAO Treasury...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>DAO Treasury FHE Pro</h1>
          <p>Confidential DAO Treasury Rebalancing</p>
        </div>
        <div className="header-actions">
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Treasury Entry
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Your Wallet</strong> to initialize FHE SDK
            </div>
            <button className="banner-close" onClick={() => setShowConnectPrompt(false)}>×</button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>Connect your wallet to perform operations</p>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <h2>Treasury Dashboard</h2>
          <div className="dashboard-panels">
            <div className="panel">
              <h3>Total Entries</h3>
              <div className="stat-value">{stats.total}</div>
            </div>
            <div className="panel">
              <h3>Verified Data</h3>
              <div className="stat-value">{stats.verified}/{stats.total}</div>
            </div>
            <div className="panel">
              <h3>Avg Public Value 1</h3>
              <div className="stat-value">{stats.avgValue1.toFixed(1)}</div>
            </div>
            <div className="panel">
              <h3>Avg Public Value 2</h3>
              <div className="stat-value">{stats.avgValue2.toFixed(1)}</div>
            </div>
          </div>
          
          <div className="panel full-width realtime-panel">
            <h3>Real-time Data</h3>
            <div className="realtime-content">
              <div className="realtime-item">
                <span>Last Update:</span>
                <strong>{new Date(realtimeData.lastUpdate).toLocaleTimeString()}</strong>
              </div>
              <div className="realtime-item">
                <span>Active Connections:</span>
                <strong>{realtimeData.activeConnections}</strong>
              </div>
            </div>
          </div>
        </div>
        
        <div className="data-section">
          <div className="section-header">
            <h2>Treasury Data</h2>
            <div className="header-actions">
              <button onClick={handleIsAvailable} className="action-btn">Check Availability</button>
              <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet to enable FHE operations</p>
              </div>
            </div>
          )}
          
          <div className="data-list">
            {treasuryData.length === 0 ? (
              <div className="no-data">
                <p>No treasury data found</p>
                <button className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`} onClick={handleCreateClick}>
                  {!isConnected ? "Connect Wallet to Create" : "Create First Entry"}
                </button>
              </div>
            ) : treasuryData.map((data, index) => (
              <div className={`data-item ${selectedData?.id === data.id ? "selected" : ""} ${data.isVerified ? "verified" : ""}`} key={index} onClick={() => setSelectedData(data)}>
                <div className="data-title">{data.name}</div>
                <div className="data-meta">
                  <span>Public1: {data.publicValue1}</span>
                  <span>Public2: {data.publicValue2}</span>
                  <span>{new Date(data.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="data-status">
                  {data.isVerified ? "✅ Verified" : "🔓 Ready for Verification"}
                  {data.isVerified && data.decryptedValue && (
                    <span className="verified-value">Decrypted: {data.decryptedValue}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        
        <div className="history-section">
          <h2>Recent Operations</h2>
          <div className="history-list">
            {history.length === 0 ? (
              <p className="no-history">No operations yet</p>
            ) : history.map((item, index) => (
              <div className="history-item" key={index}>
                <div className="history-time">{new Date(item.timestamp).toLocaleTimeString()}</div>
                <div className="history-action">{item.action}</div>
                <div className="history-data">{item.data}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateData 
          onSubmit={createData} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating} 
          data={newData} 
          setData={setNewData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedData && (
        <DataDetailModal 
          data={selectedData} 
          onClose={() => { 
            setSelectedData(null); 
            setDecryptedValue(null); 
          }} 
          decryptedValue={decryptedValue} 
          setDecryptedValue={setDecryptedValue} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedData.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateData: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  data: any;
  setData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, data, setData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'value1') {
      const intValue = value.replace(/[^\d]/g, '');
      setData({ ...data, [name]: intValue });
    } else {
      setData({ ...data, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-data-modal">
        <div className="modal-header">
          <h2>New Treasury Entry</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Value1 will be encrypted with Zama FHE (Integer only)</p>
          </div>
          <div className="form-group">
            <label>Name *</label>
            <input type="text" name="name" value={data.name} onChange={handleChange} placeholder="Entry name..." />
          </div>
          <div className="form-group">
            <label>Encrypted Value (Integer) *</label>
            <input type="number" name="value1" value={data.value1} onChange={handleChange} placeholder="Encrypted value..." step="1" min="0" />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          <div className="form-group">
            <label>Public Value 2 *</label>
            <input type="number" name="value2" value={data.value2} onChange={handleChange} placeholder="Public value..." />
            <div className="data-type-label">Public Data</div>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea name="description" value={data.description} onChange={handleChange} placeholder="Description..." rows={3} />
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button onClick={onSubmit} disabled={creating || isEncrypting || !data.name || !data.value1 || !data.value2} className="submit-btn">
            {creating || isEncrypting ? "Encrypting and Creating..." : "Create Entry"}
          </button>
        </div>
      </div>
    </div>
  );
};

const DataDetailModal: React.FC<{
  data: TreasuryData;
  onClose: () => void;
  decryptedValue: number | null;
  setDecryptedValue: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ data, onClose, decryptedValue, setDecryptedValue, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    if (decryptedValue !== null) { 
      setDecryptedValue(null); 
      return; 
    }
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedValue(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="data-detail-modal">
        <div className="modal-header">
          <h2>Data Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="data-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{data.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{data.creator.substring(0, 6)}...{data.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(data.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Value 2:</span>
              <strong>{data.publicValue2}</strong>
            </div>
            <div className="info-item">
              <span>Description:</span>
              <strong>{data.description}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Value 1</h3>
            <div className="data-row">
              <div className="data-label">Value:</div>
              <div className="data-value">
                {data.isVerified && data.decryptedValue ? 
                  `${data.decryptedValue} (On-chain Verified)` : 
                  decryptedValue !== null ? 
                  `${decryptedValue} (Locally Decrypted)` : 
                  "🔒 FHE Encrypted Integer"
                }
              </div>
              {!isConnected ? (
                <button className="decrypt-btn disabled" title="Connect wallet to decrypt">🔐 Connect to Decrypt</button>
              ) : !isFhevmInitialized ? (
                <button className="decrypt-btn disabled" title="FHEVM initializing...">⏳ Initializing...</button>
              ) : (
                <button className={`decrypt-btn ${(data.isVerified || decryptedValue !== null) ? 'decrypted' : ''}`} onClick={handleDecrypt} disabled={isDecrypting}>
                  {isDecrypting ? "🔓 Verifying..." : data.isVerified ? "✅ Verified" : decryptedValue !== null ? "🔄 Re-verify" : "🔓 Verify Decryption"}
                </button>
              )}
            </div>
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE 🔐 Self-Relaying Decryption</strong>
                <p>Data encrypted on-chain. Click to perform offline decryption and on-chain verification.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!data.isVerified && isConnected && isFhevmInitialized && (
            <button onClick={handleDecrypt} disabled={isDecrypting} className="verify-btn">
              {isDecrypting ? "Verifying on-chain..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;