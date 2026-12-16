package frc.robot.subsystems;

import com.revrobotics.PersistMode;
import com.revrobotics.RelativeEncoder;
import com.revrobotics.ResetMode;
import com.revrobotics.spark.SparkLowLevel.MotorType;
import com.revrobotics.spark.SparkMax;
import com.revrobotics.spark.SparkClosedLoopController;
import com.revrobotics.spark.SparkBase.ControlType;
import com.revrobotics.spark.config.SparkBaseConfig.IdleMode;
import com.revrobotics.spark.config.SparkMaxConfig;

import edu.wpi.first.math.MathUtil;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import edu.wpi.first.wpilibj2.command.SubsystemBase;

import frc.robot.Constants.ElevatorConstants;

public class ElevatorSubsystem extends SubsystemBase {

  private final SparkMax m_elevatorLeader =
      new SparkMax(ElevatorConstants.kElevatorLeaderCanId, MotorType.kBrushless);

  private final SparkMax m_elevatorFollower =
      new SparkMax(ElevatorConstants.kElevatorFollowerCanId, MotorType.kBrushless);

  private final RelativeEncoder m_encoder = m_elevatorLeader.getEncoder();

  private final SparkClosedLoopController m_controller =
      m_elevatorLeader.getClosedLoopController();

  private final double metersPerRev =
      (2.0 * Math.PI * ElevatorConstants.kDrumRadiusM * 2.0)
          / ElevatorConstants.kGearRatio;

  private double m_goalM = 0.0;

  public ElevatorSubsystem() {

    SparkMaxConfig leaderConfig = new SparkMaxConfig();

    leaderConfig
        .smartCurrentLimit(ElevatorConstants.kCurrentLimitAmps)
        .idleMode(IdleMode.kBrake);

    leaderConfig.encoder
        .positionConversionFactor(metersPerRev)
        .velocityConversionFactor(metersPerRev / 60.0);

    leaderConfig.closedLoop
        .pid(ElevatorConstants.kP, 0.0, ElevatorConstants.kD)
        .outputRange(-0.5, 0.5);

    leaderConfig.closedLoop.feedForward
        .kS(ElevatorConstants.kS)
        .kV(ElevatorConstants.kV)
        .kG(ElevatorConstants.kG);

    leaderConfig.closedLoop.maxMotion
        .cruiseVelocity(ElevatorConstants.kMaxVelMps)
        .maxAcceleration(ElevatorConstants.kMaxAccMpss)
        .allowedProfileError(0.01);

    SparkMaxConfig followerConfig = new SparkMaxConfig();

    followerConfig
        .smartCurrentLimit(ElevatorConstants.kCurrentLimitAmps)
        .idleMode(IdleMode.kBrake)
        .follow(m_elevatorLeader, false);

    m_elevatorLeader.configure(
        leaderConfig,
        ResetMode.kResetSafeParameters,
        PersistMode.kPersistParameters);

    m_elevatorFollower.configure(
        followerConfig,
        ResetMode.kResetSafeParameters,
        PersistMode.kPersistParameters);
  }

  public void setGoal(double meters) {

    m_goalM = MathUtil.clamp(
        meters,
        ElevatorConstants.kMinHeightM,
        ElevatorConstants.kMaxHeightM);

    m_controller.setSetpoint(
        m_goalM,
        ControlType.kMAXMotionPositionControl);
  }

  public double getHeight() {
    return m_encoder.getPosition();
  }

  public boolean isAtGoal() {
    return Math.abs(getHeight() - m_goalM) < 0.02;
  }

  public void stop() {
    m_goalM = getHeight();
    m_elevatorLeader.stopMotor();
  }

  @Override
  public void periodic() {

    double height = getHeight();

    SmartDashboard.putNumber("Elevator/Hedef_M", m_goalM);
    SmartDashboard.putNumber("Elevator/Anlik_M", height);
    SmartDashboard.putBoolean("Elevator/Hedefte", isAtGoal());
  }
}